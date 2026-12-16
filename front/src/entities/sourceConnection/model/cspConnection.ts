import { sha256Hex } from '@/shared/utils/sha256';

const READABLE_MAX = 30;
const HASH_LENGTH = 10;

/**
 * Characters a connection name may have: lowercase letters, digits and hyphens.
 * cm-honeybee addresses a connection by its id, not its name, but the name is used in list
 * searches, shown in other tools and may end up in file names, so it is kept to a safe set.
 */
export const CONNECTION_NAME_PATTERN = /^[a-z0-9-]+$/;

function asciiSafe(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * The readable middle part of a connection name: the resource's name from discovery,
 * lowercased, with anything outside [a-z0-9-] turned into a hyphen, and cut at 30
 * characters. When that leaves nothing (an empty name, or one written only in Korean),
 * the last `/` segment of the resource id gets the same treatment: for an Azure id that is
 * the VM name, while the start of the id is the same for every VM. When that is empty too,
 * the part is left out.
 */
function readablePart(resourceName: string, resourceId: string): string {
  const fromName = asciiSafe(resourceName);
  const part = fromName || asciiSafe(resourceId.split('/').pop() ?? '');
  return part.slice(0, READABLE_MAX).replace(/-+$/, '');
}

/**
 * Default name of a connection made from a cloud resource:
 * `<type>-<readable name>-<first 10 hex of sha256(groupId/resourceId)>`.
 *
 * cm-honeybee requires a connection name to be unique (case-insensitive) across every
 * source group. The readable part alone is not enough: cut to a fixed length, long ids
 * that share a prefix (Azure ids all start with `/subscriptions/<id>/resourceGroups/...`)
 * end up identical. The hash of the group id and the full resource id keeps every
 * resource apart, including the same resource added to two groups.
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
  const parts = [
    asciiSafe(resourceType),
    readablePart(resourceName, resourceId),
    hash,
  ].filter(Boolean);
  return parts.join('-');
}
