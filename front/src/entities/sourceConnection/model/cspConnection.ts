import { sha256Hex } from '@/shared/utils/sha256';

const READABLE_MAX = 30;
const HASH_LENGTH = 6;

/**
 * The readable part of a default connection name: the resource's name from discovery as
 * the CSP gives it (trimmed, cut at 30 characters). When the name is empty, the last `/`
 * segment of the resource id is used the same way: for an Azure id that is the VM name,
 * while the start of the id is the same for every VM.
 */
function readablePart(resourceName: string, resourceId: string): string {
  const part =
    resourceName.trim() || (resourceId.split('/').pop() ?? '').trim();
  return part.slice(0, READABLE_MAX).trimEnd();
}

/**
 * Default name of a connection made from a cloud resource:
 * `<resource name>-<first 6 hex of sha256(groupId/resourceId)>`, or
 * `<resource type>-<hash>` when the resource has no name to show. The type is not part
 * of a named default because the connection list shows it in its own column.
 *
 * cm-honeybee requires a connection name to be unique (case-insensitive) across every
 * source group. A name cut to a fixed length is not enough: long ids that share a prefix
 * (Azure ids all start with `/subscriptions/<id>/resourceGroups/...`) end up identical,
 * and two groups can hold resources with the same name. The hash of the group id and the
 * full resource id keeps them apart. The user can change the name before adding it; a
 * typed name is free text, like an on-premise connection name.
 */
export function cspConnectionName(
  resourceType: string,
  resourceName: string,
  resourceId: string,
  sourceGroupId: string,
): string {
  const hash = sha256Hex(`${sourceGroupId}/${resourceId}`).slice(
    0,
    HASH_LENGTH,
  );
  const readable = readablePart(resourceName, resourceId);
  return `${readable || resourceType}-${hash}`;
}
