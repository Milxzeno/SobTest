import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Copy,
  Eye,
  FilePlus2,
  Files,
  Inbox,
  LayoutGrid,
  List,
  MoreVertical,
  PenSquare,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/dashboard/AppShell';
import { Button } from '../components/ui/Button';
import { Dropdown } from '../components/ui/Dropdown';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonRows } from '../components/ui/LoadingState';
import { ShareDialog } from '../components/forms/ShareDialog';
import { DeleteFormDialog } from '../components/forms/DeleteFormDialog';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useToast } from '../contexts/ToastContext';
import {
  createNewForm,
  deleteForm,
  duplicateForm,
  listCreatorForms,
  updateFormStatus,
} from '../services/forms';
import type { Form, FormStatus } from '../types';
import { formatShortDate, toDate } from '../utils/formatters';

export default function MyForms() {
  const { user, profile, authReady } = useAuth();
  const { t, fmt } = useLanguage();
  const navigate = useNavigate();
  const toast = useToast();

  const [forms, setForms] = useState<Form[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | FormStatus>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'responses' | 'title'>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);
  const [shareTarget, setShareTarget] = useState<Form | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Form | null>(null);
  const [deleting, setDeleting] = useState(false);

  const pageSize = viewMode === 'grid' ? 9 : 10;

  useEffect(() => {
    if (!authReady || !user?.uid) return;
    setLoading(true);
    listCreatorForms(user.uid)
      .then(setForms)
      .catch((err) =>
        toast.error('Failed to load forms', err instanceof Error ? err.message : undefined)
      )
      .finally(() => setLoading(false));
  }, [authReady, user, toast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = forms.filter((f) => {
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (q && !f.title.toLowerCase().includes(q) && !f.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'responses') return b.responseCount - a.responseCount;
      if (sortBy === 'created') {
        return (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0);
      }
      return (toDate(b.updatedAt)?.getTime() || 0) - (toDate(a.updatedAt)?.getTime() || 0);
    });
    return list;
  }, [forms, search, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleCreate = async () => {
    if (!profile || creating) return;
    setCreating(true);
    try {
      const id = await createNewForm(profile.uid, profile.displayName);
      navigate(`/forms/${id}/edit`);
    } catch (err) {
      toast.error('Failed to create form', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (f: Form) => {
    if (!profile) return;
    try {
      const newId = await duplicateForm(f.id, profile.uid, profile.displayName);
      toast.success('Form duplicated');
      navigate(`/forms/${newId}/edit`);
    } catch (err) {
      toast.error('Duplicate failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleStatusChange = async (f: Form, status: FormStatus) => {
    try {
      await updateFormStatus(f.id, status);
      setForms((prev) => prev.map((item) => (item.id === f.id ? { ...item, status } : item)));
      toast.success(`Form marked as ${status}`);
    } catch (err) {
      toast.error('Status update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteForm(deleteTarget.id);
      setForms((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      toast.success('Form deleted');
      setDeleteTarget(null);
    } catch (err) {
      toast.error('Delete failed', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  const statusLabel = (s: 'all' | FormStatus) =>
    s === 'all'
      ? t.common.all
      : s === 'draft'
        ? t.common.draft
        : s === 'published'
          ? t.common.published
          : s === 'closed'
            ? t.common.closed
            : t.common.archived;

  const statusTone = (s: FormStatus) =>
    s === 'published'
      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
      : s === 'closed'
        ? 'text-amber-600 dark:text-amber-400 font-medium'
        : 'text-slate-600 dark:text-slate-400';

  const securityLabel = (m: Form['securityMode']) =>
    m === 'strict' ? t.common.strict : m === 'basic' ? t.common.basic : t.common.disabled;

  const buildDropdownItems = (f: Form) => [
    {
      label: t.myForms.previewForm,
      icon: <Eye className="w-4 h-4" />,
      onClick: () => navigate(`/forms/${f.id}/preview`),
    },
    {
      label: t.myForms.viewResponses,
      icon: <Inbox className="w-4 h-4" />,
      onClick: () => navigate(`/responses?formId=${f.id}`),
    },
    {
      label: t.myForms.duplicate,
      icon: <Copy className="w-4 h-4" />,
      onClick: () => handleDuplicate(f),
    },
    {
      label: f.status === 'published' ? t.myForms.closeForm : t.myForms.publishForm,
      onClick: () =>
        handleStatusChange(f, f.status === 'published' ? 'closed' : 'published'),
    },
    {
      label: t.myForms.archiveForm,
      onClick: () => handleStatusChange(f, 'archived'),
    },
    {
      label: t.myForms.deleteForm,
      icon: <Trash2 className="w-4 h-4" />,
      danger: true,
      onClick: () => setDeleteTarget(f),
    },
  ];

  return (
    <AppShell
      title={t.myForms.title}
      actions={
        <Button
          variant="primary"
          size="sm"
          loading={creating}
          onClick={handleCreate}
          icon={<FilePlus2 className="w-4 h-4" />}
        >
          {t.myForms.createForm}
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Toolbar: Search, Filter Tabs, Sort & Grid/Table Toggle */}
        <div className="flex flex-col xl:flex-row gap-3 xl:items-center justify-between">
          <div className="flex items-center gap-3 flex-1 max-w-lg">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder={t.myForms.searchPlaceholder}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            {!loading && (
              <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                {fmt(t.myForms.totalCount, { count: filtered.length })}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto">
              {(['all', 'draft', 'published', 'closed', 'archived'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setStatusFilter(s);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === s
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {statusLabel(s)}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort forms"
              className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="updated">{t.myForms.sortLastUpdated}</option>
              <option value="created">{t.myForms.sortDateCreated}</option>
              <option value="responses">{t.myForms.sortMostResponses}</option>
              <option value="title">{t.myForms.sortTitleAZ}</option>
            </select>

            {/* Grid / Table Toggle */}
            <div
              className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shrink-0"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                onClick={() => {
                  setViewMode('grid');
                  setPage(1);
                }}
                aria-label={t.common.gridView}
                title={t.common.gridView}
                className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('table');
                  setPage(1);
                }}
                aria-label={t.common.tableView}
                title={t.common.tableView}
                className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <SkeletonRows count={5} />
        ) : paginated.length === 0 ? (
          <EmptyState
            icon={<Files className="w-5 h-5" />}
            title={t.myForms.noFormsFound}
            description={t.myForms.noFormsDesc}
            action={
              <Button
                variant="primary"
                onClick={handleCreate}
                loading={creating}
                icon={<FilePlus2 className="w-4 h-4" />}
              >
                {t.myForms.createForm}
              </Button>
            }
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {paginated.map((f) => {
              const showCover = Boolean(f.coverImage) && !brokenImages[f.id];
              const accent = f.themeColor || '#2563EB';
              return (
                <div
                  key={f.id}
                  className="group rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] flex flex-col overflow-hidden hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  {/* Thumbnail / Theme Accent Strip */}
                  <Link
                    to={`/forms/${f.id}/edit`}
                    className="relative h-24 w-full block overflow-hidden border-b border-slate-200/70 dark:border-slate-800/70 bg-slate-100 dark:bg-slate-900"
                  >
                    {showCover ? (
                      <img
                        src={f.coverImage}
                        alt={f.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [f.id]: true }))
                        }
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div
                        className="w-full h-full"
                        style={{
                          background: `linear-gradient(135deg, ${accent}22 0%, ${accent}0a 100%)`,
                          borderTop: `3px solid ${accent}`,
                        }}
                      />
                    )}
                  </Link>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <Link
                        to={`/forms/${f.id}/edit`}
                        className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 line-clamp-1"
                      >
                        {f.title}
                      </Link>
                      {f.description ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                          {f.description}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                          {f.isQuiz ? t.common.examination : t.common.form} · {securityLabel(f.securityMode)}
                        </p>
                      )}
                    </div>

                    <div className="space-y-3">
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className={statusTone(f.status)}>{statusLabel(f.status)}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>
                          {f.questionCount} {t.common.questions}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>
                          {f.responseCount} {t.common.responses}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{formatShortDate(f.updatedAt)}</span>
                      </p>

                      <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/forms/${f.id}/edit`)}
                            icon={<PenSquare className="w-3.5 h-3.5" />}
                          >
                            {t.common.edit}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => navigate(`/responses?formId=${f.id}`)}
                            icon={<Inbox className="w-3.5 h-3.5" />}
                          >
                            {f.responseCount}
                          </Button>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setShareTarget(f)}
                            icon={<Share2 className="w-3.5 h-3.5" />}
                          >
                            {t.common.share}
                          </Button>
                          <Dropdown
                            trigger={
                              <button
                                type="button"
                                aria-label={t.common.moreActions}
                                className="h-8 w-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            }
                            items={buildDropdownItems(f)}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">{t.myForms.colTitle}</th>
                  <th className="py-3 px-4">{t.myForms.colType}</th>
                  <th className="py-3 px-4">{t.myForms.colStatus}</th>
                  <th className="py-3 px-4">{t.myForms.colSecurity}</th>
                  <th className="py-3 px-4 text-right">{t.myForms.colResponses}</th>
                  <th className="py-3 px-4">{t.myForms.colUpdated}</th>
                  <th className="py-3 px-4 text-right">{t.myForms.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80 text-sm">
                {paginated.map((f) => (
                  <tr
                    key={f.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-start gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0 mt-1.5"
                          style={{ backgroundColor: f.themeColor || '#2563EB' }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/forms/${f.id}/edit`}
                            className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            {f.title}
                          </Link>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {f.questionCount} {t.common.questions}
                            {f.isQuiz ? ` · ${f.totalPoints} ${t.common.pts}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {f.isQuiz ? t.common.examination : t.common.form}
                    </td>
                    <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${statusTone(f.status)}`}>
                      {statusLabel(f.status)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {securityLabel(f.securityMode)}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                      {f.responseCount}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatShortDate(f.updatedAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate(`/forms/${f.id}/edit`)}
                          icon={<PenSquare className="w-3.5 h-3.5" />}
                        >
                          {t.common.edit}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setShareTarget(f)}
                          icon={<Share2 className="w-3.5 h-3.5" />}
                        >
                          {t.common.share}
                        </Button>
                        <Dropdown
                          trigger={
                            <button
                              type="button"
                              aria-label={t.common.moreActions}
                              className="h-8 w-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                          }
                          items={buildDropdownItems(f)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {fmt(t.myForms.showingPage, {
                page: currentPage,
                total: totalPages,
                count: filtered.length,
              })}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t.common.previous}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage === totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t.common.next}
              </Button>
            </div>
          </div>
        )}
      </div>

      <ShareDialog
        form={shareTarget}
        open={Boolean(shareTarget)}
        onClose={() => setShareTarget(null)}
        onFormUpdated={(updates) => {
          if (!shareTarget) return;
          setForms((prev) =>
            prev.map((item) => (item.id === shareTarget.id ? { ...item, ...updates } : item))
          );
          setShareTarget((prev) => (prev ? { ...prev, ...updates } : null));
        }}
      />

      <DeleteFormDialog
        form={deleteTarget}
        open={Boolean(deleteTarget)}
        deleting={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
