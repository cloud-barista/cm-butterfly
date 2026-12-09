import { reactive } from 'vue';
import { useAxiosPost } from '@/shared/libs';

/**
 * Where a migrated infra came from, read from the labels cm-beetle puts on it when it deploys
 * (imdl/lineage): the models it was made from and when it was deployed, and on each node the
 * source machines it replaces. cm-beetle asked the portal to show these so a running infra can be
 * traced back (docs/announcements/butterfly-portal-lineage-and-ux-request.md).
 *
 * An infra made outside cm-beetle has none of these labels; its fields stay empty.
 */
export const LINEAGE_LABEL = {
  sourceModelId: 'cm-source-model-id',
  planningModelId: 'cm-planning-model-id',
  targetModelId: 'cm-target-model-id',
  migratedAt: 'cm-migrated-at',
  sourceMachineIds: 'cm-source-machine-ids',
} as const;

export interface IInfraLineage {
  sourceModelId: string;
  targetModelId: string;
  migratedAt: string;
}

export function infraLineageOf(label: any): IInfraLineage {
  return {
    sourceModelId: String(label?.[LINEAGE_LABEL.sourceModelId] ?? ''),
    targetModelId: String(label?.[LINEAGE_LABEL.targetModelId] ?? ''),
    migratedAt: String(label?.[LINEAGE_LABEL.migratedAt] ?? ''),
  };
}

export function sourceMachineIdsOf(label: any): string[] {
  return String(label?.[LINEAGE_LABEL.sourceMachineIds] ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

/** "2026-12-03T04:21:15Z" in the viewer's local time, as other dates on these screens are. */
export function formatMigratedAt(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(
    d.getHours(),
  )}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * The stored models, by id, so a label can be shown as a model name. Loaded once per page view
 * and shared by the infra and server details; a model deleted since the deploy is simply absent,
 * and the label is then shown as the bare id with that said.
 */
const index = reactive({
  loaded: false,
  loading: false,
  models: {} as Record<string, any>,
});
const getModels = useAxiosPost<any, any>('cm-damselfly/GetModels', {
  queryParams: { modelStage: 'source,planning,target' },
});

export function useModelIndex() {
  /**
   * `force` reads the list again. A model saved after the first load is not in it, and the
   * deploy that follows on the same page would otherwise show its id as not found.
   */
  function load(force = false) {
    if (index.loading || (index.loaded && !force)) return;
    index.loading = true;
    getModels
      .execute({ queryParams: { modelStage: 'source,planning,target' } })
      .then(res => {
        const list = Array.isArray(res.data?.responseData)
          ? res.data.responseData
          : [];
        index.models = Object.fromEntries(list.map((m: any) => [m.id, m]));
        index.loaded = true;
      })
      .finally(() => {
        index.loading = false;
      });
  }

  function modelText(id: string): string {
    if (!id) return '';
    const model = index.models[id];
    if (model) return `${model.userModelName || '-'} (${id})`;
    return index.loaded ? `${id} (model not found)` : id;
  }

  /** The hostname a source machine had in the source model, when that model is still there. */
  function machineText(sourceModelId: string, machineId: string): string {
    const nodes: any[] =
      index.models[sourceModelId]?.onpremiseInfraModel?.nodes ?? [];
    const node = nodes.find(n => n?.machineId === machineId);
    return node?.hostname ? `${node.hostname} (${machineId})` : machineId;
  }

  return { index, load, modelText, machineText };
}
