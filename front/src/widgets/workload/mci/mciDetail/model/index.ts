import { McisTableType, useMCIStore } from '@/entities/mci/model';
import { useGetMciInfo } from '@/entities/mci/api';
import { ref, watch } from 'vue';
import { useDefinitionTableModel } from '@/shared/hooks/table/definitionTable/useDefinitionTableModel';
import { getCloudProvidersInVms } from '@/shared/hooks/vm';
import {
  formatMigratedAt,
  infraLineageOf,
  useModelIndex,
} from '@/entities/mci/lib/lineage';

export function useMciDetailModel() {
  const mciStore = useMCIStore();
  const mciId = ref<string | null>();
  const nsId = ref<string>('');
  const tableModel = useDefinitionTableModel<Record<McisTableType, any>>();
  const modelIndex = useModelIndex();

  function initTable() {
    tableModel.initState();

    // Namespace and infra id come first, and are the two the reader copies rather than reads.
    //
    // Software migration asks for both to say where to install, and neither was on any screen -
    // the id only in the list, the namespace nowhere at all. Copying is left enabled here for the
    // same reason: these are values to carry elsewhere, not to look at.
    tableModel.tableState.fields = [
      { label: 'Namespace', name: 'nsId' },
      { label: 'Infra ID', name: 'id' },
      { label: 'Name', name: 'name', disableCopy: true },
      { label: 'Description', name: 'description', disableCopy: true },
      { label: 'Type', name: 'type', disableCopy: true },
      { label: 'Status', name: 'status', disableCopy: true },
      { label: 'Action', name: 'action', disableCopy: true },
      { label: 'Provider', name: 'provider', disableCopy: true },
      {
        label: 'Deployment Algorithm',
        name: 'deploymentAlgorithm',
        disableCopy: true,
      },
      // Where the infra came from (labels cm-beetle sets on deploy). Plain text for now: linking
      // to the models is left for later, as a link has to restore the list state it lands on.
      { label: 'Source Model', name: 'sourceModel' },
      { label: 'Target Model', name: 'targetModel' },
      { label: 'Migrated At', name: 'migratedAt', disableCopy: true },
    ];
  }

  function setMciId(_mciId: string | null) {
    mciId.value = _mciId;
  }

  function setNsId(_nsId: string) {
    nsId.value = _nsId;
  }

  function setDefineTableData(mciId: string) {
    const mci = mciStore.getMciById(mciId);
    let data: Partial<Record<McisTableType, any>> = {};

    if (mci) {
      // @ts-ignore
      data = {
        nsId: nsId.value || '',
        id: mci.id || mciId,
        name: mci.name || '',
        description: mci.description || '',
        status: mci.status || '',
        // @ts-ignore
        type: mci.type || 'Infra',
        // @ts-ignore
        action: mci.action || 'Instance',
        provider: getCloudProvidersInVms(mci.vm) || '',
        // @ts-ignore
        deploymentAlgorithm: mci.deploymentAlgorithm || '-',
      };
      const lineage = infraLineageOf(mci.label);
      if (lineage.sourceModelId || lineage.targetModelId) modelIndex.load();
      data.sourceModel = modelIndex.modelText(lineage.sourceModelId) || '-';
      data.targetModel = modelIndex.modelText(lineage.targetModelId) || '-';
      data.migratedAt = formatMigratedAt(lineage.migratedAt) || '-';
    }
    return data;
  }

  // What the screen holds can be older than the infra it shows. A model saved earlier on this
  // page is missing from the model list read before it. And cb-tumblebug reports a new infra as
  // Running a while before its labels show in a lookup - measured: Running with no labels, then
  // all of them under a minute later. Either way the lineage reads "not found" or "-" until the
  // page is opened again. So an infra without lineage is read again a few times, further apart
  // each time and only while it stays selected, and the models are read again once.
  const infraInfo = useGetMciInfo(null);
  const refreshed = new Set<string>();
  const RETRY_MS = [5_000, 15_000, 30_000, 60_000];

  function readInfraAgain(id: string, attempt: number) {
    // Given up, or left for another infra: selecting it again starts over.
    const stop = () => refreshed.delete(`infra:${id}`);
    if (attempt >= RETRY_MS.length) return stop();
    setTimeout(() => {
      if (mciId.value !== id) return stop();
      const mci = mciStore.getMciById(id);
      if (!mci) return stop();
      infraInfo
        .execute({ pathParams: { nsId: nsId.value || null, infraId: id } })
        .then(res => {
          const body: any = res.data?.responseData;
          const label = (body?.data ?? body)?.label;
          const lineage = infraLineageOf(label);
          if (!(lineage.sourceModelId || lineage.targetModelId)) {
            readInfraAgain(id, attempt + 1);
            return;
          }
          mci.label = label;
          if (mciId.value === id)
            tableModel.tableState.data = setDefineTableData(id);
        })
        .catch(() => readInfraAgain(id, attempt + 1));
    }, RETRY_MS[attempt]);
  }

  function refreshStaleLineage(id: string) {
    const mci = mciStore.getMciById(id);
    if (!mci) return;
    const lineage = infraLineageOf(mci.label);
    const hasLineage = !!(
      lineage.sourceModelId ||
      lineage.targetModelId ||
      lineage.migratedAt
    );

    if (!hasLineage) {
      if (!refreshed.has(`infra:${id}`)) {
        refreshed.add(`infra:${id}`);
        readInfraAgain(id, 0);
      }
      return;
    }

    const missing = [lineage.sourceModelId, lineage.targetModelId].some(
      m => m && !modelIndex.index.models[m],
    );
    if (missing && modelIndex.index.loaded && !refreshed.has(`models:${id}`)) {
      refreshed.add(`models:${id}`);
      modelIndex.load(true);
    }
  }

  // The names arrive after the first draw; draw again whenever the models are read.
  watch(
    () => modelIndex.index.models,
    () => {
      if (modelIndex.index.loaded && mciId.value) {
        tableModel.tableState.data = setDefineTableData(mciId.value);
        refreshStaleLineage(mciId.value);
      }
    },
  );

  watch(mciId, nv => {
    if (nv) {
      tableModel.tableState.data = setDefineTableData(nv);
      refreshStaleLineage(nv);
    } else {
      tableModel.initState();
    }
    tableModel.tableState.loading = false;
  });

  return { tableModel, initTable, setMciId, setNsId };
}
