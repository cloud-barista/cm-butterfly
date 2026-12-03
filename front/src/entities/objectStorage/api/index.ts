import { axiosInstance } from '@/shared/libs/api/instance';
import type {
  IArtifact,
  IBeetleResponse,
  IMigratedBucket,
  IObjectStorageAccessRequest,
  IRecommendedObjectStorage,
  IRefinedBucketInfo,
  IScannedBucket,
  ISourceObjectStorage,
  ObjectStorageSupport,
} from '@/entities/objectStorage/model/types';
import { OBJECT_STORAGE_SCHEMA } from '@/entities/objectStorage/model/types';

const SCAN = 'cm-beetle/ScanObjectStorage';
const INSPECT = 'cm-beetle/InspectObjectStorage';
const SUPPORT = 'cm-beetle/GetObjectStorageSupport';
const RECOMMEND = 'cm-beetle/RecommendObjectStorage';
const MIGRATE = 'cm-beetle/MigrateObjectStorage';
const LIST = 'cm-beetle/ListObjectStorages';
const GET = 'cm-beetle/GetObjectStorage';
const LIST_OBJECTS = 'cm-beetle/ListObjectStorageObjects';
const DELETE = 'cm-beetle/DeleteObjectStorage';
const LIST_ARTIFACTS = 'cm-beetle/ListArtifacts';
const CREATE_ARTIFACT = 'cm-beetle/CreateArtifact';
const UPDATE_ARTIFACT = 'cm-beetle/UpdateArtifact';
const DELETE_ARTIFACT = 'cm-beetle/DeleteArtifact';
const COLLECT_BUCKET = 'cm-honeybee/import-infra';
const COLLECT_GROUP_BUCKETS = 'cm-honeybee/Import-Bucket-Source-Group';
const GET_BUCKET_REFINED = 'cm-honeybee/Get-Bucket-Info-Refined';
const GET_BUCKET_META = 'cm-honeybee/get-data-info';
const GET_GROUP_BUCKETS_META = 'cm-honeybee/get-data-info-source-group';
const GET_GROUP_BUCKETS_REFINED =
  'cm-honeybee/Get-Bucket-Info-Source-Group-Refined';

/**
 * Every call goes through the console's proxy, which answers
 * { responseData: <subsystem body>, status }. cm-beetle's own body is
 * { success, data, message }; this unwraps both and fails loudly when cm-beetle
 * says it did not succeed, instead of handing an empty value to the screen.
 */
async function call<T>(
  operation: string,
  body: Record<string, any>,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await axiosInstance.post(operation, body, { headers });
  const payload = res.data?.responseData as IBeetleResponse<T> | T;
  if (payload && typeof payload === 'object' && 'success' in (payload as any)) {
    const wrapped = payload as IBeetleResponse<T>;
    if (!wrapped.success) {
      throw new Error(
        wrapped.error || wrapped.message || `${operation} failed`,
      );
    }
    return wrapped.data as T;
  }
  return payload as T;
}

// cm-beetle direct flow (kept for testing): the account keys are typed in and used for
// this read only.
export function scanSourceBuckets(access: IObjectStorageAccessRequest) {
  return call<IScannedBucket[]>(SCAN, { request: access });
}

export function inspectSourceBuckets(
  access: IObjectStorageAccessRequest,
  selectedBucketNames: string[],
) {
  return call<ISourceObjectStorage>(INSPECT, {
    request: { ...access, selectedBucketNames },
  });
}

export async function getObjectStorageSupport(): Promise<ObjectStorageSupport> {
  const res = await axiosInstance.post(SUPPORT, {});
  // cm-beetle 0.6.6 answers { resourceType, supports: { <csp>: {...} } }. Read that field only:
  // trying other shapes in turn would hide a changed response instead of showing it.
  return (res.data?.responseData?.supports ?? {}) as ObjectStorageSupport;
}

/**
 * `lineage` is sent the way the infra recommendation sends it. cm-beetle 0.6.4 does not read it
 * for object storage yet and ignores it; once it does, nothing here has to change.
 */
export function recommendObjectStorage(
  source: ISourceObjectStorage,
  csp: string,
  region: string,
  lineage?: Record<string, string>,
) {
  const request: Record<string, any> = {
    desiredCloud: { csp, region },
    sourceObjectStorages: source.sourceObjectStorages,
  };
  if (lineage && Object.keys(lineage).length) request.lineage = lineage;
  return call<IRecommendedObjectStorage>(RECOMMEND, { request });
}

/**
 * Creates the target buckets. With `Prefer: respond-async` cm-beetle answers 202 as soon
 * as it has taken the request and does the work behind it; the outcome is read from
 * GET /request/{reqId} with the id we send as X-Request-Id.
 */
export function migrateObjectStorage(
  nsId: string,
  target: IRecommendedObjectStorage,
  reqId: string,
  nameSeed?: string,
  lineage?: Record<string, string>,
) {
  // The lineage goes beside the model fields, as the infra migration request carries it
  // (cm-beetle labels migrated infra with it; for buckets it is not read yet).
  const request: Record<string, any> = { ...target };
  if (lineage && Object.keys(lineage).length) request.lineage = lineage;
  const body: Record<string, any> = {
    pathParams: { nsId },
    request,
  };
  if (nameSeed) body.queryParams = { nameSeed };
  return axiosInstance.post(MIGRATE, body, {
    headers: { Prefer: 'respond-async', 'X-Request-Id': reqId },
  });
}

// cm-beetle 0.6.3 answers { objectStorage: [...] } here, although its swagger
// describes an id list.
export async function listMigratedBuckets(
  nsId: string,
): Promise<IMigratedBucket[]> {
  const data = await call<{ objectStorage?: IMigratedBucket[] }>(LIST, {
    pathParams: { nsId },
  });
  return data?.objectStorage ?? [];
}

export function getMigratedBucket(nsId: string, osId: string) {
  return call<any>(GET, { pathParams: { nsId, osId } });
}

export function listBucketObjects(nsId: string, osId: string) {
  return call<any>(LIST_OBJECTS, { pathParams: { nsId, osId } });
}

/**
 * cm-beetle's delete options as it settled them in 0.6.5 (cm-beetle#585): none deletes only an
 * empty bucket; `empty` empties the bucket and keeps it; `force` empties it and deletes the
 * bucket. `reconcile` was removed; cb-tumblebug's reconcile and prune APIs cover it.
 */
export type BucketDeleteOption = '' | 'empty' | 'force';

export function deleteMigratedBucket(
  nsId: string,
  osId: string,
  option: BucketDeleteOption = '',
) {
  const body: Record<string, any> = { pathParams: { nsId, osId } };
  if (option) body.queryParams = { option };
  return call<any>(DELETE, body);
}

/**
 * Collects a bucket connection of a cloud source service. cm-honeybee looks the bucket up in
 * the source account with the credential kept on the source service and stores its settings
 * (versioning, encryption, size, object count, tags; 0.6.4+).
 */
export async function collectBucket(
  sgId: string,
  connId: string,
  countObjects = true,
) {
  // count_objects (cm-honeybee 0.6.4, default true) lists every object to report the bucket's
  // size and object count; off, a large bucket is collected quickly without those two values.
  const res = await axiosInstance.post(COLLECT_BUCKET, {
    pathParams: { sgId, connId },
    queryParams: { count_objects: String(countObjects) },
  });
  return res.data?.responseData;
}

/** One connection's outcome in a group collect (cm-honeybee import/bucket and the like). */
export interface IGroupCollectResult {
  connection_id: string;
  resource_type: string;
  results: { kind: string; status: string; error_message?: string }[];
}

/**
 * Collects every bucket connection of a cloud source service in one call (cm-honeybee
 * import/bucket). Each connection reports its own outcome; one that fails does not stop the
 * others, and the call itself fails only when none was collected.
 */
export async function collectGroupBuckets(
  sgId: string,
  countObjects = true,
): Promise<IGroupCollectResult[]> {
  const res = await axiosInstance.post(COLLECT_GROUP_BUCKETS, {
    pathParams: { sgId },
    queryParams: { count_objects: String(countObjects) },
  });
  const body = res.data?.responseData;
  return Array.isArray(body) ? body : [];
}

/** The connections of a group collect that failed, with the reason cm-honeybee gave. */
export function groupCollectFailures(
  results: IGroupCollectResult[],
): { connectionId: string; message: string }[] {
  return results.flatMap(r =>
    (r.results ?? [])
      .filter(x => x.status !== 'success')
      .map(x => ({
        connectionId: r.connection_id,
        message: x.error_message || `${x.kind} ${x.status || 'failed'}`,
      })),
  );
}

/**
 * The collected bucket in the shape of a source model (`sourceObjectStorageModel`), which is
 * what cm-damselfly stores. cm-honeybee answers an error when nothing was collected for the
 * connection; it is passed on, not replaced with defaults.
 */
export async function getRefinedBucket(
  sgId: string,
  connId: string,
): Promise<ISourceObjectStorage> {
  const res = await axiosInstance.post(GET_BUCKET_REFINED, {
    pathParams: { sgId, connId },
  });
  const body = (res.data?.responseData ?? {}) as IRefinedBucketInfo & {
    error?: string;
  };
  if (body.error) throw new Error(body.error);
  const model = body.sourceObjectStorageModel;
  if (!model || !Array.isArray(model.sourceObjectStorages)) {
    throw new Error('The source service returned no bucket information.');
  }
  return model;
}

/*
  What was collected for one bucket connection, or for every bucket connection of a source group,
  as cm-honeybee keeps it (the "Meta" side of the collect viewer), and the same in the shape of a
  source model (`{ sourceObjectStorageModel }`, the side Convert fills). They are returned as the
  proxy answered so the viewer handles them as it does infra and software.
*/
export function getBucketMeta(sgId: string, connId: string) {
  return axiosInstance.post(GET_BUCKET_META, { pathParams: { sgId, connId } });
}
/**
 * The settings that could not be read, per bucket, from the collected data's `errors`.
 * cm-honeybee fails a collect that read nothing (the collect call answers an error) but keeps a
 * bucket that was read in part as collected, with the unread items in `errors` and left out of
 * the refined model. Some are expected (Azure has no versioning to read), so they are reported
 * rather than treated as a failure. Takes the data of one connection or of a group (`minio_data`).
 */
export function bucketUnreadItems(
  meta: any,
): { bucket: string; errors: string[] }[] {
  const entries: any[] = Array.isArray(meta?.minio_data)
    ? meta.minio_data
    : meta
      ? [meta]
      : [];
  return entries
    .filter(e => Array.isArray(e?.errors) && e.errors.length > 0)
    .map(e => ({
      bucket:
        (e.buckets ?? [])
          .map((b: any) => b?.name)
          .filter(Boolean)
          .join(', ') || '-',
      errors: e.errors as string[],
    }));
}

/** One message naming each bucket and the items that could not be read from it. */
export function bucketUnreadItemsMessage(
  unread: { bucket: string; errors: string[] }[],
) {
  return unread
    .map(
      f =>
        `${f.bucket}: ${f.errors.map(e => e.split(':')[0].trim()).join(', ')}`,
    )
    .join(' / ');
}

export function getRefinedBucketResponse(sgId: string, connId: string) {
  return axiosInstance.post(GET_BUCKET_REFINED, {
    pathParams: { sgId, connId },
  });
}
export function getGroupBucketsMeta(sgId: string) {
  return axiosInstance.post(GET_GROUP_BUCKETS_META, { pathParams: { sgId } });
}
export function getGroupRefinedBuckets(sgId: string) {
  return axiosInstance.post(GET_GROUP_BUCKETS_REFINED, {
    pathParams: { sgId },
  });
}

// The artifact functions below serve System > Develop only (the cm-beetle direct test).
export function listObjectStorageModels<T>(schemaType: string) {
  return call<IArtifact<T>[]>(LIST_ARTIFACTS, {
    queryParams: { schemaType },
  });
}

/** `sourceGroupId` records which source service the buckets were collected from. */
export function saveSourceModel(
  name: string,
  description: string,
  payload: ISourceObjectStorage,
  sourceGroupId?: string,
) {
  const request: Record<string, any> = {
    name,
    description,
    category: 'infra',
    stage: 'source',
    schemaType: OBJECT_STORAGE_SCHEMA.SOURCE,
    payload,
  };
  if (sourceGroupId) request.sourceGroupId = sourceGroupId;
  return call<IArtifact<ISourceObjectStorage>>(CREATE_ARTIFACT, { request });
}

/** `parentId` links the target model to the source model it was recommended from. */
export function saveTargetModel(
  name: string,
  description: string,
  payload: IRecommendedObjectStorage,
  sourceModelId: string,
) {
  return call<IArtifact<IRecommendedObjectStorage>>(CREATE_ARTIFACT, {
    request: {
      name,
      description,
      category: 'infra',
      stage: 'target',
      schemaType: OBJECT_STORAGE_SCHEMA.TARGET,
      parentId: sourceModelId,
      payload,
    },
  });
}

/** Renames a model; the payload and lineage are sent back unchanged. */
export function updateObjectStorageModel<T>(
  artifact: IArtifact<T>,
  name: string,
  description: string,
) {
  const { id, createTime, updateTime, ...rest } = artifact as any;
  return call<IArtifact<T>>(UPDATE_ARTIFACT, {
    pathParams: { id },
    request: { ...rest, name, description },
  });
}

export function deleteObjectStorageModel(id: string) {
  return call<any>(DELETE_ARTIFACT, { pathParams: { id } });
}
