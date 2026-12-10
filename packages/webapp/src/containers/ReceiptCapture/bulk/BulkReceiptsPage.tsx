import { fetchAccounts } from '@bigcapital/sdk-ts';
import {
  Button,
  ButtonGroup,
  Callout,
  Checkbox,
  FormGroup,
  HTMLSelect,
  Icon,
  InputGroup,
  Intent,
  NonIdealState,
  ProgressBar,
  Spinner,
  Switch,
  Tag,
} from '@blueprintjs/core';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDropzone } from 'react-dropzone';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import {
  buildExpenseRequest,
  CaptureAccount,
  getOpenInvoicesForCustomer,
  getReceiptTagLabel,
  getReceiptTagOption,
  getTagCategory,
  groupCaptureAccounts,
  isNewCategory,
  loadLastUsed,
  NEW_CATEGORY_PREFIX,
  RECEIPT_TAG_OPTIONS,
  ReceiptCaptureValues,
  ReceiptTag,
  ReimburseInvoice,
  saveLastUsed,
  TAX_TREATMENT_HINTS,
  todayISO,
} from '../utils';
import {
  ACCEPTED_RECEIPT_TYPES,
  applyToReceipts,
  BulkFilter,
  BulkReceipt,
  BulkSort,
  findLikelyDuplicates,
  guessReceiptDate,
  isAcceptedReceiptFile,
  isPdf,
  isReady,
  missingFields,
  nextToDo,
  parseBulkAmount,
  summarize,
  viewReceipts,
} from './bulkUtils';
import * as store from './receiptStore';
import { DashboardPageContent } from '@/components';
import { useMoney } from '@/containers/Jobs/useMoney';
import { useAccounts, useCreateAccount } from '@/hooks/query/accounts';
import { useUploadAttachments } from '@/hooks/query/attachments';
import { useClientJobs } from '@/hooks/query/client-jobs';
import { useCustomers } from '@/hooks/query/customers';
import { useCreateExpense } from '@/hooks/query/expenses';
import { useInvoices } from '@/hooks/query/invoices';
import { useAuthOrganizationId } from '@/hooks/state';
import { useApiFetcher } from '@/hooks/useRequest';

const serverError = (err: unknown) =>
  (err as { data?: { errors?: Array<{ message?: string | null }> } })?.data
    ?.errors?.[0]?.message;

const newId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const FILTERS: Array<{ value: BulkFilter; label: string }> = [
  { value: 'todo', label: 'To do' },
  { value: 'ready', label: 'Ready' },
  { value: 'saved', label: 'Saved' },
  { value: 'all', label: 'All' },
];

const SORTS: Array<{ value: BulkSort; label: string }> = [
  { value: 'added', label: 'Order added' },
  { value: 'date', label: 'Date (oldest first)' },
  { value: 'amount', label: 'Total (largest first)' },
  { value: 'tag', label: 'Tag' },
];

/**
 * Bulk receipts: drop in a pile of old receipt photos or PDFs, sort and tag
 * them, and save each one as an expense with the file attached. The batch is
 * kept in this browser until it is saved, so it can be done over several
 * sittings.
 */
export function BulkReceiptsPage() {
  const organizationId = useAuthOrganizationId() || 'default';
  const formatMoney = useMoney();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const { data: accounts, isLoading: isAccountsLoading } = useAccounts({});
  const { mutateAsync: uploadAttachment } = useUploadAttachments();
  const { mutateAsync: createExpense } = useCreateExpense();
  const { mutateAsync: createAccount } = useCreateAccount();
  const { data: customersData } = useCustomers({ page_size: 500 });
  const customers = (customersData?.data || []) as Array<{
    id: number;
    displayName: string;
  }>;

  const { categories, paidFrom } = useMemo(
    () => groupCaptureAccounts((accounts || []) as unknown as CaptureAccount[]),
    [accounts],
  );

  const [receipts, setReceipts] = useState<BulkReceipt[]>([]);
  const [files, setFiles] = useState<Record<string, Blob>>({});
  const [loaded, setLoaded] = useState(false);
  const [storageOff, setStorageOff] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [filter, setFilter] = useState<BulkFilter>('all');
  const [sort, setSort] = useState<BulkSort>('added');
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [notice, setNotice] = useState<string | null>(null);
  const stopRef = useRef(false);

  // Load the batch kept in this browser.
  useEffect(() => {
    let cancelled = false;
    store
      .loadBatch(organizationId)
      .then(({ receipts: saved, files: savedFiles }) => {
        if (cancelled) return;
        setReceipts(saved);
        setFiles(savedFiles);
        setActiveId(saved.find((r) => r.status !== 'saved')?.id || null);
      })
      .catch(() => !cancelled && setStorageOff(true))
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  // Keep the browser copy up to date.
  useEffect(() => {
    if (!loaded || storageOff) return;
    const timer = setTimeout(() => {
      store.saveRows(organizationId, receipts).catch(() => setStorageOff(true));
    }, 400);
    return () => clearTimeout(timer);
  }, [receipts, loaded, storageOff, organizationId]);

  // Preview links for each file.
  const urls = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [id, blob] of Object.entries(files)) {
      map[id] = URL.createObjectURL(blob);
    }
    return map;
  }, [files]);
  useEffect(
    () => () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)),
    [urls],
  );

  const tagLabel = useCallback((tag: string) => getReceiptTagLabel(tag), []);
  const visible = useMemo(
    () => viewReceipts(receipts, filter, sort, tagLabel),
    [receipts, filter, sort, tagLabel],
  );
  const summary = useMemo(() => summarize(receipts), [receipts]);
  const duplicates = useMemo(() => findLikelyDuplicates(receipts), [receipts]);
  const active = receipts.find((r) => r.id === activeId) || null;

  // ---- Adding files -------------------------------------------------------

  const addFiles = useCallback(
    (picked: File[]) => {
      const usable = picked.filter(isAcceptedReceiptFile);
      const skipped = picked.length - usable.length;
      if (!usable.length) {
        if (skipped) setNotice('Those files are not photos or PDFs.');
        return;
      }
      const lastUsed = loadLastUsed(organizationId);
      const today = todayISO();
      const startAt = Date.now();
      const items = usable.map((file, i) => {
        const receipt: BulkReceipt = {
          id: newId(),
          fileName: file.name,
          fileType: file.type,
          fileSize: file.size,
          addedAt: startAt + i,
          dateGuessed: true,
          status: 'todo',
          values: {
            amount: '',
            date: guessReceiptDate(file.name, file.lastModified, today),
            description: '',
            categoryAccountId: lastUsed.categoryAccountId || '',
            paidFromAccountId: lastUsed.paidFromAccountId || '',
            receiptTag: 'other',
            reimbursable: false,
            reimburseCustomerId: '',
            reimburseInvoiceId: '',
            projectId: '',
          },
        };
        return { receipt, file };
      });
      setReceipts((list) => [...list, ...items.map((x) => x.receipt)]);
      setFiles((map) => {
        const next = { ...map };
        items.forEach(({ receipt, file }) => (next[receipt.id] = file));
        return next;
      });
      setActiveId((current) => current || items[0].receipt.id);
      if (filter === 'saved') setFilter('all');
      setNotice(
        `Added ${items.length} receipt${items.length === 1 ? '' : 's'}.` +
          (skipped
            ? ` Skipped ${skipped} file(s) that are not photos or PDFs.`
            : ''),
      );
      if (!storageOff) {
        store.addFiles(organizationId, items).catch(() => setStorageOff(true));
      }
    },
    [organizationId, storageOff, filter],
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept: ACCEPTED_RECEIPT_TYPES,
    multiple: true,
    noClick: true,
    noKeyboard: true,
    onDrop: (accepted: File[], rejected: Array<{ file: File } | File>) => {
      const rejectedFiles = rejected.map((r) =>
        r instanceof File ? r : r.file,
      );
      // HEIC photos often arrive with no type; let our own check decide.
      addFiles([...accepted, ...rejectedFiles]);
    },
  });

  // Drop remembered accounts that no longer exist in this business.
  useEffect(() => {
    if (!accounts || !receipts.length) return;
    const validCategory = (v: string) =>
      !v || isNewCategory(v) || categories.some((a) => String(a.id) === v);
    const validPaid = (v: string) =>
      !v || paidFrom.some((a) => String(a.id) === v);
    if (
      receipts.every(
        (r) =>
          validCategory(r.values.categoryAccountId) &&
          validPaid(r.values.paidFromAccountId),
      )
    )
      return;
    setReceipts((list) =>
      list.map((r) =>
        r.status === 'saved'
          ? r
          : {
              ...r,
              values: {
                ...r.values,
                categoryAccountId: validCategory(r.values.categoryAccountId)
                  ? r.values.categoryAccountId
                  : '',
                paidFromAccountId: validPaid(r.values.paidFromAccountId)
                  ? r.values.paidFromAccountId
                  : '',
              },
            },
      ),
    );
  }, [accounts, categories, paidFrom, receipts]);

  // ---- Editing ------------------------------------------------------------

  const updateReceipts = (
    ids: Iterable<string>,
    patch: (values: ReceiptCaptureValues) => Partial<ReceiptCaptureValues>,
  ) => {
    setNotice(null);
    setReceipts((list) => applyToReceipts(list, new Set(ids), patch));
  };

  const tagPatch = (tagValue: ReceiptTag) => (v: ReceiptCaptureValues) => {
    const tag = getReceiptTagOption(tagValue);
    if (!tag) return {};
    return {
      receiptTag: tag.value,
      categoryAccountId: getTagCategory(tag, categories, v.categoryAccountId),
    };
  };

  const removeReceipts = (ids: string[]) => {
    if (!ids.length) return;
    const gone = new Set(ids);
    setReceipts((list) => list.filter((r) => !gone.has(r.id)));
    setFiles((map) => {
      const next = { ...map };
      ids.forEach((id) => delete next[id]);
      return next;
    });
    setSelected((s) => new Set([...s].filter((id) => !gone.has(id))));
    if (activeId && gone.has(activeId)) {
      setActiveId(
        nextToDo(
          visible.filter((r) => !gone.has(r.id) || r.id === activeId),
          activeId,
        )?.id || null,
      );
    }
    if (!storageOff) store.removeReceipts(organizationId, ids).catch(() => {});
  };

  const goNext = () => {
    const next = nextToDo(visible, activeId);
    if (next) setActiveId(next.id);
  };

  // ---- Saving -------------------------------------------------------------

  const saveReceipts = async (ids: string[]) => {
    const toSave = receipts.filter((r) => ids.includes(r.id) && isReady(r));
    if (!toSave.length) {
      setNotice(
        'Nothing to save yet. Fill in the total, date, category and paid with.',
      );
      return;
    }
    setIsSaving(true);
    setNotice(null);
    stopRef.current = false;
    setProgress({ done: 0, total: toSave.length });

    // New categories are created once and reused across the batch.
    const createdCategories = new Map<string, number>();
    const resolveCategory = async (value: string): Promise<number> => {
      if (!isNewCategory(value)) return Number(value);
      const name = value.slice(NEW_CATEGORY_PREFIX.length);
      const key = name.toLowerCase();
      if (createdCategories.has(key)) return createdCategories.get(key)!;
      const findIt = async () =>
        (
          ((await fetchAccounts(fetcher, {})) as unknown as CaptureAccount[]) ||
          []
        ).find((a) => a.name.toLowerCase() === key);
      let account = await findIt();
      if (!account) {
        await createAccount({
          name,
          accountType: 'expense',
        } as Parameters<typeof createAccount>[0]);
        account = await findIt();
      }
      if (!account) throw new Error('category');
      createdCategories.set(key, account.id);
      return account.id;
    };

    let savedCount = 0;
    let failedCount = 0;
    let lastSaved: { category: string; paid: string } | null = null;
    const setStatus = (id: string, change: Partial<BulkReceipt>) =>
      setReceipts((list) =>
        list.map((r) => (r.id === id ? { ...r, ...change } : r)),
      );

    for (const receipt of toSave) {
      if (stopRef.current) break;
      setStatus(receipt.id, { status: 'saving', error: undefined });
      try {
        const file = files[receipt.id];
        if (!file) throw new Error('missing-file');
        const formData = new FormData();
        formData.append(
          'file',
          file instanceof File
            ? file
            : new File([file], receipt.fileName, { type: receipt.fileType }),
        );
        formData.append('internalKey', `${Date.now()}-${receipt.id}`);
        const uploaded = await uploadAttachment(formData);
        const key = (uploaded as { key?: string })?.key;
        if (!key) throw new Error('upload');

        const categoryId = await resolveCategory(
          receipt.values.categoryAccountId,
        );
        const values = {
          ...receipt.values,
          description:
            receipt.values.description.trim() ||
            receipt.fileName.replace(/\.[^.]+$/, ''),
        };
        await createExpense(
          buildExpenseRequest(values, key, categoryId) as unknown as Parameters<
            typeof createExpense
          >[0],
        );
        savedCount += 1;
        lastSaved = {
          category: String(categoryId),
          paid: receipt.values.paidFromAccountId,
        };
        // Swap the new-category placeholder for the real account.
        setReceipts((list) =>
          list.map((r) =>
            r.id === receipt.id
              ? {
                  ...r,
                  status: 'saved',
                  error: undefined,
                  values: {
                    ...r.values,
                    categoryAccountId: String(categoryId),
                  },
                }
              : r,
          ),
        );
      } catch (err) {
        failedCount += 1;
        const message =
          (err as Error)?.message === 'missing-file'
            ? 'The file is no longer in this browser. Remove it and add it again.'
            : serverError(err) ||
              'Not saved. Check your connection and try again.';
        setStatus(receipt.id, { status: 'error', error: message });
      }
      setProgress((p) => p && { ...p, done: p.done + 1 });
    }

    if (lastSaved) {
      saveLastUsed(organizationId, {
        categoryAccountId: lastSaved.category,
        paidFromAccountId: lastSaved.paid,
      });
    }
    setIsSaving(false);
    setProgress(undefined);
    setSelected(new Set());
    const stopped = stopRef.current && savedCount + failedCount < toSave.length;
    setNotice(
      [
        `Saved ${savedCount} receipt${savedCount === 1 ? '' : 's'} to Expenses.`,
        failedCount
          ? `${failedCount} did not save; they are marked in red.`
          : '',
        stopped ? 'Stopped before the rest.' : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
    if (activeId && ids.includes(activeId)) goNext();
  };

  const clearSaved = () =>
    removeReceipts(
      receipts.filter((r) => r.status === 'saved').map((r) => r.id),
    );

  // ---- Selection ----------------------------------------------------------

  const editable = visible.filter((r) => r.status !== 'saved');
  const allSelected =
    editable.length > 0 && editable.every((r) => selected.has(r.id));
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(editable.map((r) => r.id)));
  const toggleOne = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectedIds = [...selected].filter((id) =>
    receipts.some((r) => r.id === id && r.status !== 'saved'),
  );
  const selectedReady = receipts.filter(
    (r) => selected.has(r.id) && isReady(r),
  ).length;

  // ---- Render -------------------------------------------------------------

  const counts: Record<BulkFilter, number> = {
    all: summary.total,
    todo: summary.todo,
    ready: summary.ready,
    saved: summary.saved,
  };

  return (
    <DashboardPageContent>
      <Page {...getRootProps()} data-dragging={isDragActive}>
        <input {...getInputProps()} />
        {isDragActive && (
          <DropOverlay>
            <Icon icon="cloud-upload" size={40} />
            <div>Drop receipts to add them</div>
          </DropOverlay>
        )}

        <Header>
          <div>
            <Title>Bulk receipts</Title>
            <Subtitle>
              Add a stack of old receipts, tag them, then save them all as
              expenses with the photo attached.
            </Subtitle>
          </div>
          <HeaderActions>
            <Button icon="add" onClick={open} disabled={isSaving}>
              Add receipts
            </Button>
            <Button
              intent={Intent.PRIMARY}
              icon="floppy-disk"
              disabled={isSaving || summary.ready === 0}
              onClick={() =>
                saveReceipts(receipts.filter(isReady).map((r) => r.id))
              }
            >
              Save all ready ({summary.ready}
              {summary.ready ? ` · ${formatMoney(summary.readyAmount)}` : ''})
            </Button>
          </HeaderActions>
        </Header>

        {storageOff && (
          <Callout intent={Intent.WARNING}>
            This browser is not letting ProBooks keep your batch, so finish and
            save before you close this tab.
          </Callout>
        )}
        {notice && (
          <Callout
            intent={summary.failed ? Intent.WARNING : Intent.PRIMARY}
            icon="info-sign"
          >
            {notice}
          </Callout>
        )}
        {progress && (
          <SavingBar>
            <span>
              Saving {Math.min(progress.done + 1, progress.total)} of{' '}
              {progress.total}…
            </span>
            <ProgressBar
              intent={Intent.PRIMARY}
              value={progress.done / progress.total}
            />
            <Button
              small
              onClick={() => {
                stopRef.current = true;
              }}
            >
              Stop
            </Button>
          </SavingBar>
        )}

        {!loaded ? (
          <Spinner />
        ) : receipts.length === 0 ? (
          <EmptyDrop type="button" onClick={open}>
            <Icon icon="cloud-upload" size={40} />
            <strong>Drop receipt photos or PDFs here</strong>
            <span>or click to pick them. You can add hundreds at once.</span>
          </EmptyDrop>
        ) : (
          <Layout>
            <ListPane>
              <ListTools>
                <ButtonGroup>
                  {FILTERS.map((f) => (
                    <Button
                      key={f.value}
                      small
                      active={filter === f.value}
                      onClick={() => setFilter(f.value)}
                    >
                      {f.label} {counts[f.value]}
                    </Button>
                  ))}
                </ButtonGroup>
                <HTMLSelect
                  minimal
                  value={sort}
                  aria-label="Sort receipts"
                  onChange={(e) => setSort(e.target.value as BulkSort)}
                  options={SORTS}
                />
              </ListTools>

              <SelectRow>
                <Checkbox
                  checked={allSelected}
                  indeterminate={!allSelected && selectedIds.length > 0}
                  disabled={!editable.length || isSaving}
                  onChange={toggleAll}
                  label={
                    selectedIds.length
                      ? `${selectedIds.length} selected`
                      : 'Select all'
                  }
                />
                {summary.saved > 0 && (
                  <Button small minimal icon="eraser" onClick={clearSaved}>
                    Clear saved
                  </Button>
                )}
              </SelectRow>

              {selectedIds.length > 0 && (
                <BulkBar>
                  <div className="bulk-title">
                    Change {selectedIds.length} receipt
                    {selectedIds.length === 1 ? '' : 's'}
                  </div>
                  <HTMLSelect
                    fill
                    value=""
                    disabled={isSaving}
                    aria-label="Set tag for selected"
                    onChange={(e) =>
                      e.target.value &&
                      updateReceipts(
                        selectedIds,
                        tagPatch(e.target.value as ReceiptTag),
                      )
                    }
                    options={[
                      { value: '', label: 'Set what it was for…' },
                      ...RECEIPT_TAG_OPTIONS.map((o) => ({
                        value: o.value,
                        label: o.label,
                      })),
                    ]}
                  />
                  <HTMLSelect
                    fill
                    value=""
                    disabled={isSaving || isAccountsLoading}
                    aria-label="Set category for selected"
                    onChange={(e) =>
                      e.target.value &&
                      updateReceipts(selectedIds, () => ({
                        categoryAccountId: e.target.value,
                      }))
                    }
                    options={[
                      { value: '', label: 'Set category…' },
                      ...categories.map((a) => ({
                        value: String(a.id),
                        label: a.name,
                      })),
                    ]}
                  />
                  <HTMLSelect
                    fill
                    value=""
                    disabled={isSaving || isAccountsLoading}
                    aria-label="Set paid with for selected"
                    onChange={(e) =>
                      e.target.value &&
                      updateReceipts(selectedIds, () => ({
                        paidFromAccountId: e.target.value,
                      }))
                    }
                    options={[
                      { value: '', label: 'Set paid with…' },
                      ...paidFrom.map((a) => ({
                        value: String(a.id),
                        label: a.name,
                      })),
                    ]}
                  />
                  <HTMLSelect
                    fill
                    value=""
                    disabled={isSaving}
                    aria-label="Bill selected back to a client"
                    onChange={(e) => {
                      const id = e.target.value;
                      if (!id) return;
                      updateReceipts(selectedIds, () =>
                        id === 'none'
                          ? {
                              reimbursable: false,
                              reimburseCustomerId: '',
                              reimburseInvoiceId: '',
                              projectId: '',
                            }
                          : {
                              reimbursable: true,
                              reimburseCustomerId: id,
                              reimburseInvoiceId: '',
                              projectId: '',
                            },
                      );
                    }}
                    options={[
                      { value: '', label: 'Bill back to a client…' },
                      { value: 'none', label: 'Not billed back' },
                      ...customers.map((c) => ({
                        value: String(c.id),
                        label: c.displayName,
                      })),
                    ]}
                  />
                  <InputGroup
                    type="date"
                    aria-label="Set date for selected"
                    disabled={isSaving}
                    onChange={(e) =>
                      e.target.value &&
                      updateReceipts(selectedIds, () => ({
                        date: e.target.value,
                      }))
                    }
                  />
                  <div className="bulk-actions">
                    <Button
                      intent={Intent.PRIMARY}
                      disabled={isSaving || selectedReady === 0}
                      onClick={() => saveReceipts(selectedIds)}
                    >
                      Save {selectedReady} ready
                    </Button>
                    <Button
                      intent={Intent.DANGER}
                      minimal
                      icon="trash"
                      disabled={isSaving}
                      onClick={() => removeReceipts(selectedIds)}
                    >
                      Remove
                    </Button>
                  </div>
                </BulkBar>
              )}

              <ReceiptList role="list">
                {visible.length === 0 && <EmptyList>Nothing here.</EmptyList>}
                {visible.map((r) => {
                  const missing = missingFields(r.values);
                  const amount = parseBulkAmount(r.values.amount);
                  return (
                    <ReceiptRow
                      key={r.id}
                      role="listitem"
                      data-active={r.id === activeId}
                      data-status={r.status}
                    >
                      <Checkbox
                        checked={selected.has(r.id)}
                        disabled={r.status === 'saved' || isSaving}
                        onChange={() => toggleOne(r.id)}
                        aria-label={`Select ${r.values.description || r.fileName}`}
                      />
                      <RowButton
                        type="button"
                        onClick={() => setActiveId(r.id)}
                      >
                        <Thumb>
                          {isPdf(r) ? (
                            <Icon icon="document" size={22} />
                          ) : urls[r.id] ? (
                            <img src={urls[r.id]} alt="" loading="lazy" />
                          ) : (
                            <Icon icon="media" size={22} />
                          )}
                        </Thumb>
                        <RowText>
                          <div className="row-top">
                            <span className="row-name">
                              {r.values.description || r.fileName}
                            </span>
                            <span className="row-amount">
                              {amount !== null ? formatMoney(amount) : '—'}
                            </span>
                          </div>
                          <div className="row-meta">
                            <span>{r.values.date || 'No date'}</span>
                            <span>
                              · {getReceiptTagLabel(r.values.receiptTag)}
                            </span>
                          </div>
                          <div className="row-status">
                            {r.status === 'saved' && (
                              <Tag minimal intent={Intent.SUCCESS} icon="tick">
                                Saved
                              </Tag>
                            )}
                            {r.status === 'saving' && (
                              <Tag minimal icon={<Spinner size={10} />}>
                                Saving
                              </Tag>
                            )}
                            {r.status === 'error' && (
                              <Tag minimal intent={Intent.DANGER} icon="error">
                                Not saved
                              </Tag>
                            )}
                            {r.status === 'todo' &&
                              (missing.length ? (
                                <span className="muted">
                                  Needs {missing.join(', ')}
                                </span>
                              ) : (
                                <Tag minimal intent={Intent.PRIMARY}>
                                  Ready
                                </Tag>
                              ))}
                            {duplicates.has(r.id) && r.status !== 'saved' && (
                              <Tag minimal intent={Intent.WARNING}>
                                Possible duplicate
                              </Tag>
                            )}
                          </div>
                        </RowText>
                      </RowButton>
                    </ReceiptRow>
                  );
                })}
              </ReceiptList>
            </ListPane>

            <EditorPane>
              {active ? (
                <ReceiptEditor
                  key={active.id}
                  receipt={active}
                  url={urls[active.id]}
                  categories={categories}
                  paidFrom={paidFrom}
                  customers={customers}
                  isAccountsLoading={isAccountsLoading}
                  isSaving={isSaving}
                  isDuplicate={duplicates.has(active.id)}
                  onChange={(patch) =>
                    updateReceipts([active.id], (v) =>
                      typeof patch === 'function' ? patch(v) : patch,
                    )
                  }
                  onPickTag={(tag) =>
                    updateReceipts([active.id], tagPatch(tag))
                  }
                  onNext={goNext}
                  onSave={() => saveReceipts([active.id])}
                  onRemove={() => removeReceipts([active.id])}
                />
              ) : (
                <NonIdealState
                  icon="hand-left"
                  title="Pick a receipt"
                  description="Choose one on the left to fill it in."
                />
              )}
            </EditorPane>
          </Layout>
        )}
      </Page>
    </DashboardPageContent>
  );
}

interface EditorProps {
  receipt: BulkReceipt;
  url?: string;
  categories: CaptureAccount[];
  paidFrom: CaptureAccount[];
  customers: Array<{ id: number; displayName: string }>;
  isAccountsLoading: boolean;
  isSaving: boolean;
  isDuplicate: boolean;
  onChange: (
    patch:
      | Partial<ReceiptCaptureValues>
      | ((v: ReceiptCaptureValues) => Partial<ReceiptCaptureValues>),
  ) => void;
  onPickTag: (tag: ReceiptTag) => void;
  onNext: () => void;
  onSave: () => void;
  onRemove: () => void;
}

/**
 * The receipt on the right: a large preview to read from, and its fields.
 * Pressing Enter moves on to the next receipt.
 */
function ReceiptEditor({
  receipt,
  url,
  categories,
  paidFrom,
  customers,
  isAccountsLoading,
  isSaving,
  isDuplicate,
  onChange,
  onPickTag,
  onNext,
  onSave,
  onRemove,
}: EditorProps) {
  const { values } = receipt;
  const locked = receipt.status === 'saved' || receipt.status === 'saving';
  const [previewFailed, setPreviewFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const missing = missingFields(values);
  const selectedTag = getReceiptTagOption(values.receiptTag);
  const pendingCategoryName = isNewCategory(values.categoryAccountId)
    ? values.categoryAccountId.slice(NEW_CATEGORY_PREFIX.length)
    : null;

  useEffect(() => {
    if (!locked) amountRef.current?.focus();
  }, [locked]);

  const { data: clientJobs = [] } = useClientJobs(
    {
      client_id: Number(values.reimburseCustomerId) || undefined,
      status: 'active',
    },
    { enabled: !!values.reimburseCustomerId },
  );
  const { data: invoicesData, isFetching: isInvoicesFetching } = useInvoices(
    { page_size: 500 } as Parameters<typeof useInvoices>[0],
    { enabled: !!values.reimburseCustomerId } as Parameters<
      typeof useInvoices
    >[1],
  );
  const openInvoices = useMemo(
    () =>
      getOpenInvoicesForCustomer(
        (invoicesData?.data || []) as unknown as ReimburseInvoice[],
        values.reimburseCustomerId,
      ),
    [invoicesData, values.reimburseCustomerId],
  );

  const field =
    (name: keyof ReceiptCaptureValues) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      onChange({ [name]: e.target.value } as Partial<ReceiptCaptureValues>);

  return (
    <Editor
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
    >
      <Preview data-zoomed={zoomed}>
        {url && isPdf(receipt) ? (
          <iframe src={url} title={receipt.fileName} />
        ) : url && !previewFailed ? (
          <img
            src={url}
            alt={`Receipt ${receipt.fileName}`}
            onClick={() => setZoomed((z) => !z)}
            onError={() => setPreviewFailed(true)}
          />
        ) : (
          <NoPreview>
            <Icon icon="media" size={32} />
            <div>This browser can't show this file.</div>
            {url && (
              <a href={url} target="_blank" rel="noreferrer">
                Open {receipt.fileName}
              </a>
            )}
          </NoPreview>
        )}
        <PreviewCaption>
          <span title={receipt.fileName}>{receipt.fileName}</span>
          {url && (
            <a href={url} target="_blank" rel="noreferrer">
              Open full size
            </a>
          )}
        </PreviewCaption>
      </Preview>

      <Fields>
        {receipt.status === 'saved' && (
          <Callout intent={Intent.SUCCESS} icon="tick-circle">
            Saved to Expenses with the file attached.{' '}
            <Link to="/expenses">See expenses</Link>
          </Callout>
        )}
        {receipt.status === 'error' && receipt.error && (
          <Callout intent={Intent.DANGER}>{receipt.error}</Callout>
        )}
        {isDuplicate && receipt.status !== 'saved' && (
          <Callout intent={Intent.WARNING}>
            Another receipt in this batch has the same total and date, or is the
            same file. Check it isn't a duplicate.
          </Callout>
        )}

        <FieldRow>
          <FormGroup label="Total" labelFor="bulk-amount">
            <InputGroup
              id="bulk-amount"
              inputRef={amountRef}
              inputMode="decimal"
              placeholder="0.00"
              leftIcon="dollar"
              disabled={locked}
              value={values.amount}
              onChange={field('amount')}
            />
          </FormGroup>
          <FormGroup
            label="Date"
            labelFor="bulk-date"
            helperText={
              receipt.dateGuessed
                ? 'Guessed from the file. Check it.'
                : undefined
            }
          >
            <InputGroup
              id="bulk-date"
              type="date"
              disabled={locked}
              value={values.date}
              onChange={field('date')}
            />
          </FormGroup>
        </FieldRow>

        <FormGroup label="Store or note" labelFor="bulk-description">
          <InputGroup
            id="bulk-description"
            placeholder="Home Depot, mulch"
            disabled={locked}
            value={values.description}
            onChange={field('description')}
          />
        </FormGroup>

        <FormGroup label="What was it for?">
          <TagChoices role="radiogroup" aria-label="What was it for?">
            {RECEIPT_TAG_OPTIONS.map((option) => (
              <TagChoice
                key={option.value}
                type="button"
                role="radio"
                disabled={locked}
                aria-checked={values.receiptTag === option.value}
                data-selected={values.receiptTag === option.value}
                onClick={() => onPickTag(option.value)}
              >
                <Icon icon={option.icon as never} size={14} />
                <span>{option.label}</span>
              </TagChoice>
            ))}
          </TagChoices>
          {selectedTag && (
            <Hint>{TAX_TREATMENT_HINTS[selectedTag.taxTreatment]}</Hint>
          )}
        </FormGroup>

        <FieldRow>
          <FormGroup label="Category" labelFor="bulk-category">
            <HTMLSelect
              id="bulk-category"
              fill
              disabled={locked || isAccountsLoading}
              value={values.categoryAccountId}
              onChange={field('categoryAccountId')}
              options={[
                { value: '', label: 'Pick a category' },
                ...(pendingCategoryName
                  ? [
                      {
                        value: values.categoryAccountId,
                        label: `${pendingCategoryName} (new category)`,
                      },
                    ]
                  : []),
                ...categories.map((a) => ({
                  value: String(a.id),
                  label: a.name,
                })),
              ]}
            />
          </FormGroup>
          <FormGroup label="Paid with" labelFor="bulk-paid-from">
            <HTMLSelect
              id="bulk-paid-from"
              fill
              disabled={locked || isAccountsLoading}
              value={values.paidFromAccountId}
              onChange={field('paidFromAccountId')}
              options={[
                { value: '', label: 'Pick an account' },
                ...paidFrom.map((a) => ({
                  value: String(a.id),
                  label: a.name,
                })),
              ]}
            />
          </FormGroup>
        </FieldRow>

        <Switch
          checked={values.reimbursable}
          disabled={locked}
          label="Bill it back to a client"
          onChange={(e) => {
            const checked = (e.target as HTMLInputElement).checked;
            onChange(
              checked
                ? { reimbursable: true }
                : {
                    reimbursable: false,
                    reimburseCustomerId: '',
                    reimburseInvoiceId: '',
                    projectId: '',
                  },
            );
          }}
        />

        {values.reimbursable && (
          <ReimburseBox>
            <FormGroup label="Client" labelFor="bulk-customer">
              <HTMLSelect
                id="bulk-customer"
                fill
                disabled={locked}
                value={values.reimburseCustomerId}
                onChange={(e) =>
                  onChange({
                    reimburseCustomerId: e.target.value,
                    reimburseInvoiceId: '',
                    projectId: '',
                  })
                }
                options={[
                  { value: '', label: 'Pick a client' },
                  ...customers.map((c) => ({
                    value: String(c.id),
                    label: c.displayName,
                  })),
                ]}
              />
            </FormGroup>
            {values.reimburseCustomerId && clientJobs.length > 0 && (
              <FormGroup label="Job" labelFor="bulk-job">
                <HTMLSelect
                  id="bulk-job"
                  fill
                  disabled={locked}
                  value={values.projectId}
                  onChange={field('projectId')}
                  options={[
                    { value: '', label: 'No specific job' },
                    ...clientJobs.map((j) => ({
                      value: String(j.id),
                      label: j.name,
                    })),
                  ]}
                />
              </FormGroup>
            )}
            {values.reimburseCustomerId && (
              <FormGroup
                label="Add to invoice"
                labelFor="bulk-invoice"
                helperText={
                  values.reimburseInvoiceId
                    ? 'It goes on the invoice as a line item, with the receipt attached.'
                    : values.projectId
                      ? "It will be on the job's next invoice."
                      : 'You can add it to an invoice later.'
                }
              >
                <HTMLSelect
                  id="bulk-invoice"
                  fill
                  disabled={locked || isInvoicesFetching}
                  value={values.reimburseInvoiceId}
                  onChange={field('reimburseInvoiceId')}
                  options={[
                    { value: '', label: 'Not yet' },
                    ...openInvoices.map((inv) => ({
                      value: String(inv.id),
                      label: `${inv.invoiceNo || `Invoice ${inv.id}`}${
                        inv.isDelivered ? '' : ' (draft)'
                      }${inv.totalFormatted ? ` · ${inv.totalFormatted}` : ''}`,
                    })),
                  ]}
                />
              </FormGroup>
            )}
          </ReimburseBox>
        )}

        <EditorActions>
          <Button
            intent={Intent.PRIMARY}
            icon="floppy-disk"
            disabled={locked || isSaving || missing.length > 0}
            onClick={onSave}
            title={missing.length ? `Needs ${missing.join(', ')}` : undefined}
          >
            Save this receipt
          </Button>
          <Button type="submit" rightIcon="arrow-right">
            Next
          </Button>
          <span className="spacer" />
          <Button
            minimal
            intent={Intent.DANGER}
            icon="trash"
            disabled={receipt.status === 'saving' || isSaving}
            onClick={onRemove}
          >
            Remove
          </Button>
        </EditorActions>
        {!locked && (
          <Hint>
            {missing.length
              ? `Still needs: ${missing.join(', ')}. Press Enter to go to the next receipt.`
              : 'Ready to save. Press Enter to go to the next receipt.'}
          </Hint>
        )}
      </Fields>
    </Editor>
  );
}

const Page = styled.div`
  position: relative;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 100%;

  .muted {
    opacity: 0.65;
  }
`;

const DropOverlay = styled.div`
  position: absolute;
  inset: 8px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  border: 2px dashed #2d72d2;
  border-radius: 12px;
  background: rgba(45, 114, 210, 0.08);
  color: #2d72d2;
  font-size: 16px;
  font-weight: 600;
  pointer-events: none;
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
`;

const Title = styled.h2`
  margin: 0 0 4px;
  font-size: 22px;
  font-weight: 600;
`;

const Subtitle = styled.div`
  opacity: 0.7;
  max-width: 560px;
`;

const HeaderActions = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
`;

const SavingBar = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  span {
    white-space: nowrap;
  }
`;

const EmptyDrop = styled.button`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 280px;
  border: 2px dashed rgba(45, 114, 210, 0.6);
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font-size: 15px;
  cursor: pointer;

  .bp4-icon {
    color: #2d72d2;
  }
  span {
    opacity: 0.7;
  }
  &:focus-visible {
    outline: 2px solid #2d72d2;
    outline-offset: 2px;
  }
`;

const Layout = styled.div`
  display: grid;
  grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

const ListPane = styled.section`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`;

const ListTools = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;

const SelectRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 30px;
  padding: 0 4px;

  .bp4-control {
    margin: 0;
  }
`;

const BulkBar = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  background: rgba(45, 114, 210, 0.08);
  border: 1px solid rgba(45, 114, 210, 0.3);

  .bulk-title {
    grid-column: 1 / -1;
    font-weight: 600;
  }
  .bulk-actions {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
  }
`;

const ReceiptList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: calc(100vh - 260px);
  overflow-y: auto;
  padding-right: 2px;

  @media (max-width: 900px) {
    max-height: 360px;
  }
`;

const EmptyList = styled.div`
  padding: 16px;
  opacity: 0.65;
`;

const ReceiptRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 10px;
  border: 1px solid transparent;

  .bp4-control {
    margin: 0;
  }
  &[data-active='true'] {
    border-color: #2d72d2;
    background: rgba(45, 114, 210, 0.06);
  }
  &[data-status='saved'] {
    opacity: 0.7;
  }
  &[data-status='error'] {
    border-color: rgba(205, 66, 70, 0.5);
  }
`;

const RowButton = styled.button`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid #2d72d2;
    outline-offset: 2px;
    border-radius: 6px;
  }
`;

const Thumb = styled.div`
  flex: none;
  width: 44px;
  height: 56px;
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(128, 128, 128, 0.12);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .bp4-icon {
    color: #5f6b7c;
  }
`;

const RowText = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;

  .row-top {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .row-name {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row-amount {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .row-meta {
    display: flex;
    gap: 4px;
    font-size: 12px;
    opacity: 0.7;
  }
  .row-status {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    font-size: 12px;
    min-height: 20px;
    align-items: center;
  }
`;

const EditorPane = styled.section`
  position: sticky;
  top: 12px;
  min-width: 0;
  border-radius: 12px;
  border: 1px solid rgba(128, 128, 128, 0.25);
  background: var(--color-card-background, #fff);
  padding: 16px;
`;

const Editor = styled.form`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 380px);
  gap: 20px;

  @media (max-width: 1200px) {
    grid-template-columns: 1fr;
  }
`;

const Preview = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;

  img,
  iframe {
    display: block;
    width: 100%;
    height: calc(100vh - 280px);
    min-height: 360px;
    border: 0;
    border-radius: 8px;
    background: rgba(128, 128, 128, 0.1);
  }
  img {
    object-fit: contain;
    cursor: zoom-in;
  }
  &[data-zoomed='true'] img {
    height: auto;
    max-height: none;
    object-fit: initial;
    cursor: zoom-out;
  }
  @media (max-width: 1200px) {
    img,
    iframe {
      height: 420px;
      min-height: 0;
    }
  }
`;

const PreviewCaption = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  opacity: 0.75;

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const NoPreview = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 320px;
  border-radius: 8px;
  background: rgba(128, 128, 128, 0.1);
  text-align: center;
`;

const Fields = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;

  .bp4-form-group {
    margin-bottom: 10px;
  }
  .bp4-callout {
    margin-bottom: 8px;
  }
`;

const FieldRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
`;

const TagChoices = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
`;

const TagChoice = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid rgba(128, 128, 128, 0.45);
  background: transparent;
  color: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.2;
  text-align: left;
  cursor: pointer;

  .bp4-icon {
    flex: none;
    color: #5f6b7c;
  }
  &[data-selected='true'] {
    border-color: #2d72d2;
    background: #2d72d2;
    color: #fff;

    .bp4-icon {
      color: #fff;
    }
  }
  &:disabled {
    cursor: default;
    opacity: 0.6;
  }
  &:focus-visible {
    outline: 2px solid #2d72d2;
    outline-offset: 2px;
  }
`;

const ReimburseBox = styled.div`
  margin: 4px 0 8px;
  padding: 10px 10px 0;
  border-radius: 10px;
  border: 1px solid rgba(128, 128, 128, 0.3);
`;

const EditorActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;

  .spacer {
    flex: 1;
  }
`;

const Hint = styled.div`
  margin-top: 6px;
  font-size: 12px;
  opacity: 0.7;
`;
