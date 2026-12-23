import {
  COMMUNITY_TOPIC_LABELS,
  COMMUNITY_TOPICS,
  type CommunityTopic,
  EVENT_DEFAULT_DURATION_MINUTES,
  EVENT_FORMAT_LABELS,
  EVENT_FORMATS,
  EVENT_MAX_DURATION_MINUTES,
  EVENT_MIN_DURATION_MINUTES,
  EVENT_TIMEZONE,
  EVENT_VENUE_KINDS,
  EVENT_VENUE_LABELS,
  EVENT_VOICE_CAPACITY_MAX,
  type EventFormat,
  type EventVenueKind,
  formatDateTimeSaoPaulo,
  isSafeHttpUrl,
  normalizeEventStartsAtIso,
  type PlazaEventItem,
} from '@saas-town/shared';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  createPlazaEvent,
  fetchPlazaEvents,
  getPlazaEventIcsUrl,
  setPlazaEventRsvp,
} from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

export interface PlazaEventsModalProps {
  standaloneOpen?: boolean;
  initialEvents?: PlazaEventItem[];
}

export function PlazaEventsModal({
  standaloneOpen = false,
  initialEvents,
}: PlazaEventsModalProps = {}) {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const townStores = useSessionStore((state) => state.townStores);
  const openModal = useSessionStore((state) => state.openModal);
  const closeModal = useSessionStore((state) => state.closeModal);

  const isVisible = standaloneOpen || activeModal === 'plaza_events';
  const canSchedule = Boolean(authUser && (authUser.role === 'admin' || authUser.isHost));

  const [events, setEvents] = useState<PlazaEventItem[]>(() => initialEvents ?? []);
  const [formatFilter, setFormatFilter] = useState<EventFormat | 'all'>('all');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Formulário rápido para Anfitriões / Admin
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState<EventFormat>('roda_tematica');
  const [topic, setTopic] = useState<CommunityTopic | ''>('marketing');
  const [startsAt, setStartsAt] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number>(EVENT_DEFAULT_DURATION_MINUTES);
  const [venueKind, setVenueKind] = useState<EventVenueKind>('plaza_mesa_2');
  const [venueStoreSlug, setVenueStoreSlug] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [creating, setCreating] = useState(false);

  const loadEvents = useCallback(
    async (signal?: AbortSignal) => {
      if (initialEvents) {
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await fetchPlazaEvents(signal);
        setEvents(list);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar agenda da praça.');
      } finally {
        setLoading(false);
      }
    },
    [initialEvents],
  );

  useEffect(() => {
    if (!isVisible) {
      return;
    }
    const controller = new AbortController();
    void loadEvents(controller.signal);
    return () => {
      controller.abort();
    };
  }, [isVisible, loadEvents]);

  if (!isVisible) {
    return null;
  }

  const filteredEvents =
    formatFilter === 'all' ? events : events.filter((ev) => ev.format === formatFilter);

  const handleToggleRsvp = async (ev: PlazaEventItem) => {
    if (!authUser) {
      closeModal();
      openModal('auth', { authMode: 'login' });
      return;
    }
    setBusyId(ev.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const nextAttending = !ev.viewerRsvped;
      const updated = await setPlazaEventRsvp(ev.id, nextAttending, true);
      setEvents((prev) => prev.map((item) => (item.id === ev.id ? updated : item)));
      setFeedback(
        nextAttending
          ? 'Presença confirmada! Você receberá lembrete se ativado.'
          : 'Presença cancelada.',
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível confirmar presença.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleReminder = async (ev: PlazaEventItem) => {
    if (!authUser || !ev.viewerRsvped) {
      return;
    }
    setBusyId(ev.id);
    setErrorMsg(null);
    try {
      const updated = await setPlazaEventRsvp(ev.id, true, !ev.viewerReminderEnabled);
      setEvents((prev) => prev.map((item) => (item.id === ev.id ? updated : item)));
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao atualizar lembrete.');
    } finally {
      setBusyId(null);
    }
  };

  const handleGoToVenue = (ev: PlazaEventItem) => {
    if (ev.venueKind === 'store_office' && ev.venueStoreSlug) {
      void socketClient.teleportLot({ storeSlug: ev.venueStoreSlug });
    } else {
      socketClient.teleportToDistrict('praca-central');
    }
    closeModal();
  };

  const handleCreateEvent = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !description.trim() || !startsAt) {
      setErrorMsg('Preencha título, descrição e data/hora do encontro.');
      return;
    }
    const normalizedIso = normalizeEventStartsAtIso(startsAt);
    if (!normalizedIso) {
      setErrorMsg('Data/hora inválida.');
      return;
    }
    const trimmedUrl = externalUrl.trim();
    if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
      setErrorMsg('O link externo precisa começar com https:// ou http://.');
      return;
    }
    if (venueKind === 'store_office' && !venueStoreSlug) {
      setErrorMsg('Selecione a loja anfitriã para clínica no escritório.');
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await createPlazaEvent({
        title: title.trim(),
        description: description.trim(),
        startsAt: normalizedIso,
        format,
        topic: topic || null,
        durationMinutes,
        timezone: EVENT_TIMEZONE,
        venueKind,
        venueStoreSlug: venueKind === 'store_office' ? venueStoreSlug : null,
        externalUrl: trimmedUrl || null,
      });
      setEvents((prev) => [...prev, res.event]);
      setTitle('');
      setDescription('');
      setStartsAt('');
      setExternalUrl('');
      setShowCreate(false);
      setFeedback('Encontro agendado na agenda da comunidade!');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao agendar encontro.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plaza-events-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="plaza-events-title" className="text-lg font-bold text-white">
              Encontros · Praça Central
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Horários em Brasília (<span className="font-mono">{EVENT_TIMEZONE}</span>). Voz nativa
              comportada até {EVENT_VOICE_CAPACITY_MAX} pessoas por sala.
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Filtros por formato + botão para Anfitrião/Admin */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFormatFilter('all')}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                formatFilter === 'all'
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-950 text-slate-300'
              }`}
            >
              Todos
            </button>
            {EVENT_FORMATS.map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                  formatFilter === fmt
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
              >
                {fmt === 'encontro_comunidade' ? 'Encontros' : EVENT_FORMAT_LABELS[fmt]}
              </button>
            ))}
          </div>

          {canSchedule ? (
            <button
              type="button"
              onClick={() => setShowCreate((prev) => !prev)}
              className="rounded-xl border border-amber-400/60 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              {showCreate ? 'Fechar formulário' : '+ Agendar encontro'}
            </button>
          ) : null}
        </div>

        {/* Criação rápida (Anfitrião / Admin) */}
        {canSchedule && showCreate ? (
          <form
            onSubmit={handleCreateEvent}
            className="mt-3 space-y-2.5 rounded-xl border border-amber-500/35 bg-slate-950/80 p-3.5 text-xs"
          >
            <p className="font-semibold text-amber-200">
              Agendar encontro ({EVENT_TIMEZONE} · Brasília)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Título do encontro"
                aria-label="Título do encontro"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              />
              <select
                value={format}
                onChange={(event) => setFormat(event.target.value as EventFormat)}
                aria-label="Formato do encontro"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              >
                {EVENT_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {EVENT_FORMAT_LABELS[fmt]}
                  </option>
                ))}
              </select>
              <select
                value={topic}
                onChange={(event) => setTopic(event.target.value as CommunityTopic | '')}
                aria-label="Tema do encontro"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              >
                <option value="">Sem tema específico</option>
                {COMMUNITY_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {COMMUNITY_TOPIC_LABELS[t]}
                  </option>
                ))}
              </select>
              <select
                value={venueKind}
                onChange={(event) => setVenueKind(event.target.value as EventVenueKind)}
                aria-label="Local do encontro"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              >
                {EVENT_VENUE_KINDS.map((vk) => (
                  <option key={vk} value={vk}>
                    {EVENT_VENUE_LABELS[vk]}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                required
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
                aria-label="Data e hora (Brasília)"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              />
              <input
                type="number"
                min={EVENT_MIN_DURATION_MINUTES}
                max={EVENT_MAX_DURATION_MINUTES}
                value={durationMinutes}
                onChange={(event) => setDurationMinutes(Number(event.target.value))}
                aria-label="Duração em minutos"
                placeholder="Duração (min)"
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              />
            </div>
            {venueKind === 'store_office' ? (
              <select
                value={venueStoreSlug}
                onChange={(event) => setVenueStoreSlug(event.target.value)}
                aria-label="Loja anfitriã"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              >
                <option value="">Selecione uma loja...</option>
                {townStores.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : null}
            <input
              type="url"
              value={externalUrl}
              onChange={(event) => setExternalUrl(event.target.value)}
              placeholder="Link externo opcional (ex.: Google Meet para > 5 pessoas)"
              aria-label="Link externo opcional"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
            <textarea
              rows={2}
              required
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Descrição curta do encontro..."
              aria-label="Descrição do encontro"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-amber-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {creating ? 'Agendando...' : 'Publicar encontro'}
              </button>
            </div>
          </form>
        ) : null}

        {feedback ? (
          <p
            role="status"
            className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
          >
            {feedback}
          </p>
        ) : null}

        {errorMsg ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}

        <div className="mt-4 space-y-3">
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Carregando agenda...</p>
          ) : filteredEvents.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Nenhum encontro encontrado neste filtro.
            </p>
          ) : (
            filteredEvents.map((ev) => {
              const isRecurring = Boolean(ev.recurrence);
              const safeExternal =
                ev.externalUrl && isSafeHttpUrl(ev.externalUrl) ? ev.externalUrl : null;
              const exceedsNativeCap = ev.rsvpCount > EVENT_VOICE_CAPACITY_MAX;
              const isBusy = busyId === ev.id;

              return (
                <article
                  key={ev.id}
                  className={`rounded-2xl border p-4 text-xs ${
                    isRecurring
                      ? 'border-emerald-500/50 bg-emerald-950/25'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-white">{ev.title}</h3>
                      <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                        {EVENT_FORMAT_LABELS[ev.format]}
                      </span>
                      {ev.topic ? (
                        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200">
                          {COMMUNITY_TOPIC_LABELS[ev.topic]}
                        </span>
                      ) : null}
                    </div>
                    {ev.recurrence ? (
                      <span className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        {ev.recurrence}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-1.5 text-slate-300">{ev.description}</p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                    <span className="font-mono text-slate-200">
                      {formatDateTimeSaoPaulo(ev.startsAt)} (Brasília) · {ev.durationMinutes} min
                    </span>
                    <span>📍 {ev.venueLabel}</span>
                    <span>
                      👥 {ev.rsvpCount} {ev.rsvpCount === 1 ? 'confirmado' : 'confirmados'}
                    </span>
                  </div>

                  {exceedsNativeCap && !safeExternal ? (
                    <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
                      Acima de {EVENT_VOICE_CAPACITY_MAX} pessoas: sugerimos adicionar um link
                      externo (ex.: Meet) para o encontro.
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleRsvp(ev)}
                        className={`rounded-xl px-3 py-1.5 font-semibold transition ${
                          ev.viewerRsvped
                            ? 'border border-emerald-400 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                            : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                        }`}
                      >
                        {ev.viewerRsvped ? 'Confirmado ✓' : 'Vou participar'}
                      </button>

                      {ev.viewerRsvped ? (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            disabled={isBusy}
                            checked={Boolean(ev.viewerReminderEnabled)}
                            onChange={() => void handleToggleReminder(ev)}
                            className="h-3.5 w-3.5 rounded border-slate-600 accent-emerald-500"
                          />
                          <span>Lembrar 1h antes</span>
                        </label>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={getPlazaEventIcsUrl(ev.id)}
                        download
                        className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400"
                      >
                        Baixar .ics
                      </a>
                      {safeExternal ? (
                        <a
                          href={safeExternal}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Abrir sala externa ↗
                        </a>
                      ) : null}
                      {ev.venueKind !== 'external' ? (
                        <button
                          type="button"
                          onClick={() => handleGoToVenue(ev)}
                          className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400"
                        >
                          Ir ao local
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
