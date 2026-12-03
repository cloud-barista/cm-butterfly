import { formatBytes } from '@/widgets/models/objectStorageBuckets/model/format';
import {
  modelCategoryOf,
  type IStoredMigrationModel,
} from '@/entities/migrationModel';

/**
 * What a model holds, as a short list beside its Details tab.
 *
 * The details show who a model is (name, stage, lineage); what it holds was only readable in the
 * JSON view. A few fields per item are enough to pick and compare models without opening it - the
 * rest stays in the JSON. Infra models of both stages show the same columns, so a source server and
 * the target node group recommended for it can be read side by side; the machine ID joins them
 * (cm-beetle labels each node group with the source machine it came from).
 *
 * Software models have no field that names what is in them consistently, so their tab is empty.
 */
export type ContentTab = 'servers' | 'buckets' | 'software';

export const CONTENT_TAB_LABEL: Record<ContentTab, string> = {
  servers: 'Servers',
  buckets: 'Buckets',
  software: 'Software',
};

export function contentTabOf(model: IStoredMigrationModel): ContentTab | null {
  let category;
  try {
    category = modelCategoryOf(model);
  } catch {
    return null;
  }
  if (category === 'objectStorage') return 'buckets';
  if (category === 'software') return 'software';
  return 'servers';
}

export interface IServerRow {
  key: string;
  name: string;
  /** Short machine IDs; the full ones are in `machineIdsFull`. */
  machineIds: string;
  machineIdsFull: string;
  os: string;
  cpuMemory: string;
  spec: string;
  ports: string[];
}

// cm-beetle imdl/lineage: the label on a recommended node group naming its source machines.
const SOURCE_MACHINE_IDS_LABEL = 'cm-source-machine-ids';

function shortId(id: string) {
  return id.length > 8 ? id.slice(0, 8) : id;
}

function joinIds(ids: string[]) {
  return {
    machineIds: ids.length ? ids.map(shortId).join(', ') : '-',
    machineIdsFull: ids.join(', '),
  };
}

function cpuMemory(vcpu?: number, memoryGiB?: number) {
  if (!vcpu && !memoryGiB) return '-';
  return `${vcpu ?? '-'} vCPU / ${memoryGiB ?? '-'} GiB`;
}

function sortPorts(ports: Set<string>) {
  return [...ports].sort(
    (a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b),
  );
}

/** Ports the source server listens on, other than on loopback ("22/tcp"). */
function listeningPorts(node: any): string[] {
  const seen = new Set<string>();
  for (const p of node?.listeningPorts ?? []) {
    const bind = String(p?.bindAddress ?? '');
    if (bind.startsWith('127.') || bind === '::1') continue;
    if (p?.port === undefined || p?.port === null) continue;
    seen.add(`${p.port}/${String(p.protocol ?? '').toLowerCase()}`);
  }
  return sortPorts(seen);
}

/** On-premise and cloud sources are refined into the same node model by cm-honeybee. */
export function sourceServerRows(model: any): IServerRow[] {
  const nodes: any[] = model?.onpremiseInfraModel?.nodes ?? [];
  return nodes.map((n, i) => ({
    key: n?.machineId || `node-${i}`,
    name: n?.hostname || '-',
    ...joinIds(n?.machineId ? [n.machineId] : []),
    os: n?.os?.prettyName || n?.os?.name || '-',
    cpuMemory: cpuMemory(n?.cpu?.threads || n?.cpu?.cpus, n?.memory?.totalSize),
    spec: '-',
    ports: listeningPorts(n),
  }));
}

/** Inbound TCP/UDP ports of the security groups a node group uses ("80/tcp"). */
function securityGroupPorts(cloud: any, groupIds: string[]): string[] {
  const seen = new Set<string>();
  for (const sg of cloud?.targetSecurityGroupList ?? []) {
    if (!groupIds.includes(sg?.name)) continue;
    for (const r of sg?.firewallRules ?? []) {
      const protocol = String(r?.Protocol ?? '').toLowerCase();
      if (String(r?.Direction ?? '').toLowerCase() !== 'inbound') continue;
      if (protocol !== 'tcp' && protocol !== 'udp') continue;
      for (const p of String(r?.Ports ?? '').split(',')) {
        const port = p.trim();
        if (port) seen.add(`${port}/${protocol}`);
      }
    }
  }
  return sortPorts(seen);
}

/**
 * One row per node group. A standard recommendation makes one node group of one node per source
 * server; only servers behind an NLB are merged into one group, shown with its size.
 */
export function targetServerRows(model: any): IServerRow[] {
  const cloud = model?.cloudInfraModel;
  const groups: any[] = cloud?.targetInfra?.nodeGroups ?? [];
  const specs: any[] = cloud?.targetSpecList ?? [];
  const images: any[] = cloud?.targetOsImageList ?? [];
  return groups.map((g, i) => {
    const spec = specs.find(s => s?.id === g?.specId);
    const image = images.find(img => img?.id === g?.imageId);
    const size = Number(g?.nodeGroupSize ?? 1);
    const ids = String(g?.label?.[SOURCE_MACHINE_IDS_LABEL] ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    return {
      key: g?.name || `group-${i}`,
      name: `${g?.name || '-'}${size > 1 ? ` ×${size}` : ''}`,
      ...joinIds(ids),
      os: image?.osType || '-',
      cpuMemory: cpuMemory(spec?.vCPU, spec?.memoryGiB),
      spec: spec?.cspSpecName || '-',
      ports: securityGroupPorts(cloud, g?.securityGroupIds ?? []),
    };
  });
}

export interface IBucketRow {
  key: string;
  [column: string]: string;
}

function onOff(value?: boolean) {
  return value ? 'on' : 'off';
}

/** Source and planning models list the buckets as collected; a target lists the ones to create. */
export function bucketRows(model: any): IBucketRow[] {
  if (model?.modelStage === 'target') {
    return (model?.targetObjectStorageModel?.targetObjectStorages ?? []).map(
      (b: any) => ({
        key: b?.sourceBucketName ?? '',
        sourceBucket: b?.sourceBucketName ?? '-',
        name: b?.bucketName ?? '-',
        versioning: onOff(b?.versioningEnabled),
        cors: onOff(b?.corsEnabled),
      }),
    );
  }
  return (model?.sourceObjectStorageModel?.sourceObjectStorages ?? []).map(
    (b: any) => ({
      key: b?.bucketName ?? '',
      name: b?.bucketName ?? '-',
      versioning: onOff(b?.versioningEnabled),
      encryption: onOff(b?.encryptionEnabled),
      public: b?.isPublic ? 'yes' : 'no',
      cors: onOff(b?.corsEnabled),
      size: formatBytes(b?.totalSizeBytes),
      objects:
        b?.objectCount === undefined || b?.objectCount === null
          ? '-'
          : String(b.objectCount),
    }),
  );
}
