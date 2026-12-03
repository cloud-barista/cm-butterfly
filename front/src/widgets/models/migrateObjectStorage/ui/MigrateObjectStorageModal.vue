<script setup lang="ts">
import { i18n } from '@/app/i18n';
import {
  PButtonModal,
  PFieldGroup,
  PTextInput,
  PSpinner,
} from '@cloudforet-test/mirinae';
import { computed, reactive } from 'vue';
import { useRouter } from 'vue-router/composables';
import { migrateObjectStorage } from '@/entities/objectStorage/api';
import type { IObjectStorageModel } from '@/entities/objectStorage/model/types';
import { beetleLineageOf } from '@/entities/migrationModel';
import { useGetBeetleRequest } from '@/entities/mci/api';
import { DEFAULT_NAMESPACE } from '@/shared/constants/namespace';
import { WORKLOAD_OPERATIONS_ROUTE } from '@/app/providers/router/routes/constants';
import { showSuccessMessage } from '@/shared/utils';

/**
 * Creates the buckets of an object storage target model in the target cloud
 * (cm-beetle MigrateObjectStorage). Object storage migration ends here: cm-cicada has no
 * bucket task, so the console starts it directly from the target model and follows the
 * request until cm-beetle reports the outcome. The migrated buckets are then managed under
 * Workload Operations > Object Storages, which is also where a later data migration picks its
 * destination.
 *
 * The request carries the target model's lineage as the infra migration does. cm-beetle 0.6.4
 * does not read it for buckets yet, so the created buckets do not carry it until it does.
 */
interface IProps {
  target: IObjectStorageModel;
}
const props = defineProps<IProps>();
const emit = defineEmits(['update:close-modal']);

const router = useRouter();
const nsId = DEFAULT_NAMESPACE;
const storage = computed(() => props.target?.targetObjectStorageModel);

const state = reactive({
  nameSeed: '',
  running: false,
  status: '' as '' | 'Handling' | 'Success' | 'Error',
  message: '',
  reqId: '',
  // cm-beetle 0.6.5+: the outcome of a finished migration, "created" when every bucket and
  // its versioning and CORS settings were made, "partial" with warnings when some were not.
  resultStatus: '',
  warnings: [] as string[],
});

// The prefix becomes part of each bucket name, so it follows bucket naming. cm-beetle
// rejects one that does not start with a letter or digit only after the request is sent.
const SEED_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const seedError = computed(() => {
  const seed = state.nameSeed.trim();
  if (!seed || SEED_PATTERN.test(seed)) return '';
  return 'Use lowercase letters, digits and hyphens, starting with a letter or digit. It becomes part of the bucket name.';
});

/**
 * The name each bucket will get, as cm-beetle builds it: with a prefix it is "{prefix}-{name}"
 * ("mig" + "os-01" -> "mig-os-01"), without one the recommended name as it is. Shown live so
 * the prefix explains itself as it is typed.
 */
function bucketNameToCreate(name: string) {
  const seed = state.nameSeed.trim();
  return seed && !seedError.value ? `${seed}-${name}` : name;
}

// cm-beetle answers a rejected request with { success: false, error: "..." }.
function errorText(e: unknown, fallback: string) {
  return (
    (e as any)?.response?.data?.responseData?.error ||
    (e as any)?.response?.data?.responseData?.message ||
    (e as any)?.message ||
    fallback
  );
}

function newRequestId() {
  return `bf-os-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// cm-beetle keeps the request record after the 202, so the outcome is read from it.
async function pollRequest(reqId: string) {
  const res = useGetBeetleRequest(reqId);
  for (;;) {
    await new Promise(r => setTimeout(r, 3000));
    try {
      const { data } = await res.execute();
      const body: any = data.responseData;
      const details = body?.data ?? body;
      const status = details?.status as string | undefined;
      if (status === 'Success' || status === 'Error') {
        state.status = status;
        state.message = details?.errorResponse ?? '';
        const result = details?.responseData?.data ?? details?.responseData;
        state.resultStatus = result?.status ?? '';
        state.warnings = Array.isArray(result?.warnings) ? result.warnings : [];
        return;
      }
      state.status = 'Handling';
    } catch (e) {
      state.status = 'Error';
      state.message = errorText(e, 'Could not read the request status.');
      return;
    }
  }
}

async function handleMigrate() {
  if (!storage.value || seedError.value) return;
  state.running = true;
  state.status = 'Handling';
  state.message = '';
  state.resultStatus = '';
  state.warnings = [];
  state.reqId = newRequestId();
  try {
    await migrateObjectStorage(
      nsId,
      storage.value,
      state.reqId,
      state.nameSeed.trim() || undefined,
      beetleLineageOf(props.target) as Record<string, string>,
    );
    await pollRequest(state.reqId);
    if (state.status === 'Success')
      showSuccessMessage(
        'success',
        state.resultStatus === 'partial'
          ? 'Some buckets or settings were not created. See the warnings.'
          : 'Buckets created',
      );
  } catch (e) {
    state.status = 'Error';
    state.message = errorText(e, 'Migration request failed.');
  } finally {
    state.running = false;
  }
}

function goToObjectStorages() {
  emit('update:close-modal', false);
  router.push({ name: WORKLOAD_OPERATIONS_ROUTE.OBJECT_STORAGES._NAME });
}
</script>

<template>
  <p-button-modal
    :visible="true"
    header-title="Migrate Object Storage"
    size="md"
    :disabled="state.running || state.status === 'Success' || !!seedError"
    :loading="state.running"
    @confirm="handleMigrate"
    @cancel="emit('update:close-modal', false)"
    @close="emit('update:close-modal', false)"
  >
    <template #body>
      <div class="os-migrate" data-testid="os-migrate-body">
        <p class="note">
          Creates
          {{ storage?.targetObjectStorages?.length ?? 0 }} bucket(s) in
          {{ storage?.targetCloud?.csp }} /
          {{ storage?.targetCloud?.region }} (namespace {{ nsId }}). Moving the
          objects inside the buckets (data migration) is planned for a later
          release.
        </p>
        <p-field-group label="Name prefix">
          <p-text-input
            v-model="state.nameSeed"
            :invalid="!!seedError"
            data-testid="os-migrate-name-seed"
            placeholder="e.g. mig"
          />
          <p
            v-if="seedError"
            class="seed-error"
            data-testid="os-migrate-name-seed-error"
          >
            {{ seedError }}
          </p>
          <p v-else class="seed-help" data-testid="os-migrate-name-seed-help">
            Added in front of each bucket name, e.g. mig → mig-os-01. Leave it
            empty to use the names as they are.
          </p>
        </p-field-group>
        <table class="buckets" data-testid="os-migrate-buckets">
          <thead>
            <tr>
              <th>Source bucket</th>
              <th>Bucket to create</th>
              <th>Versioning</th>
              <th>CORS</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="b in storage?.targetObjectStorages ?? []"
              :key="b.sourceBucketName"
              :data-testid="`os-migrate-bucket-${b.sourceBucketName}`"
            >
              <td>{{ b.sourceBucketName }}</td>
              <td
                class="to-create"
                :data-testid="`os-migrate-bucket-name-${b.sourceBucketName}`"
              >
                {{ bucketNameToCreate(b.bucketName) }}
              </td>
              <td>{{ b.versioningEnabled ? 'on' : 'off' }}</td>
              <td>{{ b.corsEnabled ? 'on' : 'off' }}</td>
            </tr>
          </tbody>
        </table>
        <p
          class="status"
          :data-status="state.status"
          data-testid="os-migrate-status"
        >
          <template v-if="state.status">
            <p-spinner v-if="state.status === 'Handling'" size="sm" />
            {{ state.status }}
            <span v-if="state.message">: {{ state.message }}</span>
            <span class="req">request {{ state.reqId }}</span>
          </template>
        </p>
        <div
          v-if="state.status === 'Success' && state.resultStatus"
          class="result"
          data-testid="os-migrate-result"
          :data-result-status="state.resultStatus"
        >
          <span>Result: {{ state.resultStatus }}</span>
          <ul v-if="state.warnings.length" data-testid="os-migrate-warnings">
            <li v-for="(w, i) in state.warnings" :key="i">{{ w }}</li>
          </ul>
        </div>
        <p class="next">
          <button
            v-if="state.status === 'Success'"
            type="button"
            class="link"
            data-testid="os-migrate-go-workloads"
            @click="goToObjectStorages"
          >
            View in Workload Operations > Object Storages ->
          </button>
        </p>
      </div>
    </template>
    <template #close-button>
      <span data-testid="os-migrate-cancel">{{
        i18n.t('COMPONENT.BUTTON_MODAL.CANCEL')
      }}</span>
    </template>
    <template #confirm-button>
      <span data-testid="os-migrate-start">Create Buckets</span>
    </template>
  </p-button-modal>
</template>

<style scoped lang="postcss">
.os-migrate {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  /* No top padding: the modal header already leaves room under the title, and this body opens
     with a small grey line that otherwise floats as if something above it were missing. */
  padding: 0 0.5rem 0.5rem;
}
.note {
  font-size: 0.875rem;
  color: #6b7280;
}
.buckets {
  width: 100%;
  font-size: 0.875rem;
  border: 1px solid #e5e7eb;
  border-collapse: collapse;
  th,
  td {
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid #f3f4f6;
    text-align: left;
  }
  th {
    background: #f9fafb;
    font-weight: 600;
  }
  .to-create {
    font-weight: 700;
    color: #111827;
  }
}
.seed-help {
  margin-top: 0.25rem;
  font-size: 0.75rem;
  color: #6b7280;
}
.status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
}
.result {
  font-size: 0.875rem;
}
.result[data-result-status='partial'] {
  color: #b45309;
}
.status[data-status='Success'] {
  color: #15803d;
}
.status[data-status='Error'] {
  color: #dc2626;
}
.seed-error {
  margin-top: 0.25rem;
  font-size: 0.75rem;
  color: #dc2626;
}
.req {
  font-size: 0.75rem;
  color: #9ca3af;
}
.link {
  color: #1d4ed8;
  font-size: 0.875rem;
}
</style>
