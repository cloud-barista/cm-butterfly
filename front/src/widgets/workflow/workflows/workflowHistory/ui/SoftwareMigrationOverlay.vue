<script setup lang="ts">
import {
  PIconButton,
  PSpinner,
  PToolboxTable,
  PBadge,
  PDefinitionTable,
  PTooltip,
} from '@cloudforet-test/mirinae';
import { IWorkflowRun } from '@/entities/workflow/model/types';
import { useDefinitionTableModel } from '@/shared/hooks/table/definitionTable/useDefinitionTableModel';
import { ref, watch, onBeforeMount, onBeforeUnmount } from 'vue';
import { useToolboxTableModel } from '@/shared/hooks/table/toolboxTable/useToolboxTableModel';
import { useGetSoftwareMigrationStatus } from '@/entities/workflow/api/index';

interface Props {
  isVisible: boolean;
  selectedRun: IWorkflowRun | null;
  executionIds: string[];
}

interface IRunInfo {
  runId: string;
  state: string;
  executionDate: string;
  executionId: string;
}

const props = defineProps<Props>();
const emit = defineEmits(['close']);

// Manage SW migration status data (stores results for multiple execution IDs)
const swMigrationDataList = ref<any[]>([]);
const swLoading = ref(false);
const swError = ref<string>('');

// Run Information definition table model
const { tableState: runInfoTableState } = useDefinitionTableModel<IRunInfo>();

// Toolbox Table model
const swTableModel = useToolboxTableModel<any>();

// Initialize table
function initSwTable() {
  swTableModel.tableState.fields = [
    { label: 'No', name: 'row_number' },
    { label: 'Software Name', name: 'software_name' },
    { label: 'Version', name: 'software_version' },
    { label: 'Install Type', name: 'software_install_type' },
    { label: 'Status', name: 'status' },
    { label: 'Target Namespace', name: 'target_namespace_id' },
    { label: 'Target Infra', name: 'target_infra_id' },
    { label: 'Target Node', name: 'target_node_id' },
    { label: 'Error', name: 'error_message', width: '450px' },
  ] as any;

  swTableModel.tableOptions.pageSize = 15;
}

const handleClose = () => {
  emit('close');
};

const handlePageSizeChange = (pageSize: number) => {
  swTableModel.tableState.currentPage = 1;
  swTableModel.tableState.startPage = 0;
  swTableModel.tableOptions.pageSize = pageSize;
  swTableModel.handleChange(null);
};

// Status badge style
const getStatusBadgeType = (status: string) => {
  switch (status) {
    case 'finished':
      return 'green';
    case 'failed':
      return 'red';
    case 'installing':
      return 'blue';
    case 'ready':
      return 'gray';
    case 'finished with error':
      return 'yellow';
    default:
      return 'gray';
  }
};

// Load SW migration status - query all execution IDs in parallel.
//
// `silent` re-reads in the background: the table stays on screen with the page the reader is on,
// instead of being swapped for the loading spinner every few seconds.
const loadSwMigrationStatus = async (silent = false) => {
  // If there is no execution ID to query, say why there are no results. Silently
  // showing an empty screen reads to the user as "no software is installed" — when in
  // fact the query itself couldn't run.
  if (!props.executionIds || props.executionIds.length === 0) {
    swMigrationDataList.value = [];
    swError.value =
      'This task has no software migration execution ID, so results cannot be retrieved.';
    return;
  }

  if (!silent) swLoading.value = true;
  swError.value = '';
  try {
    const results = await Promise.all(
      props.executionIds.map(async executionId => {
        try {
          const { data, execute } = useGetSoftwareMigrationStatus(executionId);
          await execute();

          if (data.value?.responseData) {
            return data.value.responseData;
          }

          // If the response is empty, surface it as is. Previously it was replaced
          // with a mock, which made the migration look successful.
          throw new Error(
            `Failed to fetch software migration status (execution ${executionId})`,
          );
        } catch (apiError) {
          swError.value =
            apiError instanceof Error
              ? apiError.message
              : `Failed to fetch software migration status (execution ${executionId})`;
          return null;
        }
      }),
    );

    swMigrationDataList.value = results.filter(r => r !== null);

    if (swMigrationDataList.value.length > 0) {
      updateRunInfoData(props.executionIds.join(', '));
    }
  } catch (error) {
    swMigrationDataList.value = [];
    swError.value =
      error instanceof Error
        ? error.message
        : 'Failed to fetch software migration status';
  } finally {
    swLoading.value = false;
    scheduleAutoRefresh();
  }
};

/*
  The workflow task only hands the work to cm-grasshopper and ends; the packages are installed after
  that. So the screen is usually opened while they still read "ready" or "installing". Without a
  re-read the reader sees that state forever and has to close and reopen the screen to learn how it
  ended. While anything is still on its way, read again every few seconds, and say so on screen.
*/
const AUTO_REFRESH_MS = 10_000;
const PENDING_STATUSES = ['ready', 'installing'];
const isAutoRefreshing = ref(false);
let autoRefreshTimer: ReturnType<typeof setTimeout> | null = null;

function stopAutoRefresh() {
  if (autoRefreshTimer) clearTimeout(autoRefreshTimer);
  autoRefreshTimer = null;
  isAutoRefreshing.value = false;
}

function scheduleAutoRefresh() {
  stopAutoRefresh();
  if (!props.isVisible || swError.value) return;
  // Read the answer itself: the table rows are filled by a watcher that runs after this.
  const pending = swMigrationDataList.value.some((data: any) =>
    (data?.target_mappings ?? []).some((mapping: any) =>
      (mapping?.software_migration_status_list ?? []).some((sw: any) =>
        PENDING_STATUSES.includes(sw?.status),
      ),
    ),
  );
  if (!pending) return;
  isAutoRefreshing.value = true;
  autoRefreshTimer = setTimeout(
    () => loadSwMigrationStatus(true),
    AUTO_REFRESH_MS,
  );
}

const handleRefresh = () => loadSwMigrationStatus(true);

// Update Run Information data
const updateRunInfoData = (executionId: string) => {
  if (!props.selectedRun) return;

  runInfoTableState.fields = [
    { name: 'runId', label: 'Run ID' },
    { name: 'state', label: 'State' },
    { name: 'executionDate', label: 'Execution Date' },
    { name: 'executionId', label: 'Execution ID' },
  ];

  runInfoTableState.data = {
    runId: props.selectedRun.workflow_run_id,
    state: props.selectedRun.state,
    executionDate: props.selectedRun.execution_date,
    executionId: executionId,
  };
};

watch(
  swMigrationDataList,
  () => {
    if (!swMigrationDataList.value || swMigrationDataList.value.length === 0) {
      swTableModel.tableState.items = [];
      return;
    }

    const allRows: any[] = [];

    swMigrationDataList.value.forEach(swMigrationData => {
      if (!swMigrationData?.target_mappings) return;

      swMigrationData.target_mappings.forEach((mapping: any) => {
        mapping.software_migration_status_list.forEach((sw: any) => {
          allRows.push({
            ...sw,
            target_node_id: mapping.target.node_id,
            target_infra_id: mapping.target.infra_id,
            target_namespace_id: mapping.target.namespace_id,
            overall_status: mapping.status,
            execution_id: swMigrationData.execution_id,
          });
        });
      });
    });

    const sortedRows = allRows.sort((a, b) => (a.order || 0) - (b.order || 0));

    swTableModel.tableState.items = sortedRows.map((row, index) => ({
      ...row,
      row_number: index + 1,
    }));
    swTableModel.handleChange(null);
  },
  { deep: true },
);

// Load SW status when the overlay is open and its executionIds change. The hidden copies in the
// other screens do not fetch.
watch(
  () => [props.isVisible, props.executionIds] as const,
  ([visible, ids]) => {
    if (visible && ids && ids.length > 0) {
      loadSwMigrationStatus();
    } else {
      stopAutoRefresh();
    }
  },
  { immediate: true },
);

onBeforeMount(() => {
  initSwTable();
});

onBeforeUnmount(() => {
  stopAutoRefresh();
});
</script>

<template>
  <transition name="slide-down-up" @after-leave="handleClose">
    <!--
      v-if, not v-show: the overlay is placed in three screens (run viewer, run history, run detail),
      and closed copies left in the DOM kept the same data-testid, so the one actually open could not
      be told apart.
    -->
    <div
      v-if="props.isVisible"
      class="page-layer"
      data-testid="sw-migration-overlay"
    >
      <div class="page-top">
        <p-icon-button
          style-type="transparent"
          name="ic_arrow-left"
          width="2rem"
          height="2rem"
          @click="handleClose"
        />
        <p class="page-title">Software Migration Status</p>
      </div>

      <div class="overlay-content">
        <!-- Run Information -->
        <div v-if="swMigrationDataList.length > 0" class="run-info">
          <h3>Run Information</h3>
          <p-definition-table
            :fields="runInfoTableState.fields"
            :data="runInfoTableState.data"
          />
        </div>

        <!-- Loading -->
        <div v-if="swLoading" class="loading-section">
          <p-spinner size="xl" />
          <p>Loading software migration status...</p>
        </div>

        <!-- Error — report the failure as is instead of masking it with a mock -->
        <div
          v-else-if="swError"
          class="error-section"
          data-testid="sw-migration-error"
        >
          <p-i name="ic_error-filled" width="1.5rem" height="1.5rem" />
          <p>{{ swError }}</p>
        </div>

        <!-- SW Migration Status -->
        <div
          v-else-if="
            swMigrationDataList.length > 0 &&
            swTableModel.tableState.items.length > 0
          "
          class="sw-migration-status"
        >
          <div class="summary-section">
            <h3>Summary</h3>
            <div class="summary-cards">
              <div class="summary-card">
                <span class="label">Total Executions</span>
                <span
                  class="value"
                  data-testid="sw-migration-total-executions"
                  >{{ swMigrationDataList.length }}</span
                >
              </div>
              <div class="summary-card">
                <span class="label">Total Software</span>
                <span class="value" data-testid="sw-migration-total-software">{{
                  swTableModel.tableState.items.length
                }}</span>
              </div>
            </div>
          </div>

          <div class="table-section" data-testid="sw-migration-table">
            <h3>
              Software Migration Details
              <span
                v-if="isAutoRefreshing"
                class="auto-refresh"
                data-testid="sw-migration-auto-refresh"
              >
                Auto-refreshing · 10s
              </span>
            </h3>
            <p-toolbox-table
              :fields="swTableModel.tableState.fields"
              :items="swTableModel.tableState.displayItems"
              :loading="swLoading"
              :total-count="swTableModel.tableState.tableCount"
              :page-size.sync="swTableModel.tableOptions.pageSize"
              :this-page.sync="swTableModel.tableState.currentPage"
              :sortable="swTableModel.tableOptions.sortable"
              :sort-by="swTableModel.tableOptions.sortBy"
              @change="swTableModel.handleChange"
              @update:page-size="handlePageSizeChange"
              @refresh="handleRefresh"
            >
              <template #col-software_version-format="{ value }">
                <p-tooltip
                  v-if="value"
                  :contents="value"
                  position="bottom-end"
                  class="version-tooltip"
                >
                  <span class="version-text">{{ value }}</span>
                </p-tooltip>
                <span v-else>-</span>
              </template>
              <template #col-status-format="{ value }">
                <p-badge
                  :badge-type="getStatusBadgeType(value)"
                  style-type="subtle"
                >
                  {{ value }}
                </p-badge>
              </template>
              <template #col-error_message-format="{ value }">
                <p-tooltip
                  v-if="value"
                  :contents="value"
                  position="bottom-end"
                  class="error-tooltip"
                >
                  <span class="error-text">{{ value }}</span>
                </p-tooltip>
                <span v-else class="no-error">-</span>
              </template>
            </p-toolbox-table>
          </div>
        </div>

        <!-- No Data -->
        <div v-else class="no-data">
          <p>No software migration data available</p>
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped lang="postcss">
.slide-down-up-enter-active {
  transition: transform 0.8s ease;
  transform: translateY(0);
}

.slide-down-up-leave-active {
  transition: all 0.5s ease;
  transform: translateY(100%);
  opacity: 0;
}

.slide-down-up-enter {
  transform: translateY(100%);
}

.page-layer {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: white;
  z-index: 1000;
  overflow-y: auto;
  @apply p-[1.5rem];

  .page-top {
    @apply flex gap-[0.75rem] items-center;
    margin-bottom: 1.375rem;

    .page-title {
      font-size: 1.5rem;
      font-weight: 700;
    }
  }
}

.overlay-content {
  @apply p-[1.5rem];
  background: #f8f9fa;
  border-radius: 8px;

  .run-info {
    margin-bottom: 2rem;

    h3 {
      font-size: 1.25rem;
      font-weight: 600;
      margin-bottom: 1rem;
      color: #374151;
    }
  }

  .auto-refresh {
    margin-left: 0.5rem;
    font-size: 0.75rem;
    font-weight: normal;
    color: #6b6e78;
  }

  .loading-section {
    padding: 4rem;
    text-align: center;
    color: #6b7280;
    background: white;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;

    p {
      margin: 0;
      font-size: 0.875rem;
    }
  }

  .sw-migration-status {
    .summary-section {
      margin-bottom: 2rem;

      h3 {
        font-size: 1.25rem;
        font-weight: 600;
        margin-bottom: 1rem;
        color: #374151;
      }

      .summary-cards {
        display: flex;
        gap: 1rem;

        .summary-card {
          background: white;
          border-radius: 8px;
          padding: 1.5rem;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);

          .label {
            font-size: 0.875rem;
            color: #6b7280;
            font-weight: 500;
          }

          .value {
            font-size: 2rem;
            color: #1e40af;
            font-weight: 700;
          }
        }
      }
    }

    .table-section {
      h3 {
        font-size: 1.25rem;
        font-weight: 600;
        margin-bottom: 1rem;
        color: #374151;
      }

      .version-tooltip {
        display: inline-block;
        max-width: 200px;
      }

      .version-text {
        font-size: 0.875rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        display: block;
        cursor: pointer;
      }

      .error-tooltip {
        display: inline-block;
        max-width: 400px;
      }

      .error-text {
        font-size: 0.875rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        display: block;
        cursor: pointer;
      }

      .no-error {
        color: #9ca3af;
      }
    }
  }

  .no-data {
    padding: 4rem;
    text-align: center;
    color: #6b7280;
    background: white;
    border-radius: 8px;
    font-style: italic;

    p {
      margin: 0;
      font-size: 1rem;
    }
  }
}
</style>
