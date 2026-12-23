import {
  ALL_LOTS,
  ALL_STREETS,
  type FacadeStyle,
  isSafeHttpUrl,
  PRODUCT_STAGE_LABELS,
  PRODUCT_STAGES,
  type ProductStage,
  SLUG_REGEX,
  STORE_NAME_MAX_LENGTH,
  STORE_OUTDOOR_MAX_LENGTH,
  STORE_PRESENTATION_LONG_MAX,
  STORE_PRESENTATION_PARTNERSHIP_MAX,
  STORE_PROFILE_TAGS,
  STORE_TAGLINE_MAX_LENGTH,
  STREET_1_ID,
} from '@saas-town/shared';
import { type ChangeEvent, type FormEvent, useEffect, useState } from 'react';
import {
  ApiError,
  createFounderStore,
  fetchFounderStores,
  fetchTownState,
  uploadStoreLogo,
  validateLogoFileClient,
} from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

function slugifyName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

const COLOR_PRESETS = ['#3b82f6', '#10b981', '#f97316', '#8b5cf6', '#ec4899', '#0ea5e9'] as const;

export function CreateStoreModal() {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const features = useSessionStore((state) => state.features);
  const townStores = useSessionStore((state) => state.townStores);
  const reservedLotKeys = useSessionStore((state) => state.reservedLotKeys);
  const unlockedBlocks = useSessionStore((state) => state.unlockedBlocks);
  const preselectedLotIndex = useSessionStore((state) => state.preselectedLotIndex);
  const preselectedStreetId = useSessionStore((state) => state.preselectedStreetId);
  const openModal = useSessionStore((state) => state.openModal);
  const closeModal = useSessionStore((state) => state.closeModal);
  const markLotReserved = useSessionStore((state) => state.markLotReserved);
  const applyTownState = useSessionStore((state) => state.applyTownState);
  const setFounderStoresCount = useSessionStore((state) => state.setFounderStoresCount);

  const [streetId, setStreetId] = useState<string>(STREET_1_ID);
  const [lotIndex, setLotIndex] = useState<number | null>(null);
  const [facadeStyle, setFacadeStyle] = useState<FacadeStyle>('brick');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState('CRM & Vendas');
  const [accentColor, setAccentColor] = useState<string>(COLOR_PRESETS[0]);
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [highlight1, setHighlight1] = useState('');
  const [highlight2, setHighlight2] = useState('');
  const [highlight3, setHighlight3] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('https://');
  const [demoUrl, setDemoUrl] = useState('');
  const [outdoorTagline, setOutdoorTagline] = useState('');
  const [profileTags, setProfileTags] = useState<string[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponDescription, setCouponDescription] = useState('');
  const [productStage, setProductStage] = useState<ProductStage | ''>('');
  const [whatILearned, setWhatILearned] = useState('');
  const [whereImStuck, setWhereImStuck] = useState('');
  const [partnershipOffer, setPartnershipOffer] = useState('');
  const [partnershipSeek, setPartnershipSeek] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdStoreName, setCreatedStoreName] = useState<string | null>(null);

  useEffect(() => {
    if (activeModal !== 'create_store') {
      return;
    }
    setErrorMsg(null);
    setCreatedStoreName(null);

    const targetStreet = preselectedStreetId ?? STREET_1_ID;
    setStreetId(targetStreet);
    setFacadeStyle(
      targetStreet === 'ia-dados' || targetStreet === 'financas-ops' ? 'corporate_tower' : 'brick',
    );

    const streetLots = ALL_LOTS.filter((l) => l.streetId === targetStreet);
    const occupiedIndices = new Set(
      townStores
        .filter((s) => s.streetId === targetStreet && s.lotIndex !== null)
        .map((s) => s.lotIndex as number),
    );
    const isLotUnlocked = (blockIdx: number) =>
      blockIdx === 0 ||
      unlockedBlocks.some((b) => b.streetId === targetStreet && b.blockIndex === blockIdx);

    if (
      typeof preselectedLotIndex === 'number' &&
      !occupiedIndices.has(preselectedLotIndex) &&
      !reservedLotKeys.includes(`${targetStreet}:${preselectedLotIndex}`)
    ) {
      setLotIndex(preselectedLotIndex);
      return;
    }

    const firstFree = streetLots.find(
      (lot) =>
        isLotUnlocked(lot.blockIndex) &&
        !occupiedIndices.has(lot.lotIndex) &&
        !reservedLotKeys.includes(`${targetStreet}:${lot.lotIndex}`),
    );
    setLotIndex(firstFree ? firstFree.lotIndex : null);
  }, [
    activeModal,
    preselectedLotIndex,
    preselectedStreetId,
    townStores,
    reservedLotKeys,
    unlockedBlocks,
  ]);

  if (activeModal !== 'create_store') {
    return null;
  }

  // Gate: exige conta logada + e-mail verificado
  if (!authUser) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-store-gate-title"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
          <h2 id="create-store-gate-title" className="text-lg font-bold text-white">
            Cadastrar seu SaaS na cidade
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            Para reservar um lote na Rua 1 e montar sua loja interativa, entre ou crie uma conta
            gratuita (com verificação de e-mail).
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-300"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => openModal('auth', { authMode: 'register' })}
              className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Entrar ou criar conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!authUser.emailVerified) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-store-verify-title"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
          <h2 id="create-store-verify-title" className="text-lg font-bold text-white">
            Verifique seu e-mail primeiro
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            Sua conta (<strong className="text-white">{authUser.email}</strong>) ainda precisa de
            verificação de e-mail antes de reservar um lote na Rua 1.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-300"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => openModal('auth', { authMode: 'verify_email' })}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Inserir token de verificação
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyName(value));
    }
  };

  const handleToggleTag = (tag: string) => {
    setProfileTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleLogoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setLogoFile(null);
      return;
    }
    const err = validateLogoFileClient(file);
    if (err) {
      setErrorMsg(err);
      setLogoFile(null);
      event.target.value = '';
      return;
    }
    setErrorMsg(null);
    setLogoFile(file);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    if (lotIndex === null) {
      setErrorMsg('Selecione um lote livre na Rua 1.');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('Informe o nome do SaaS.');
      return;
    }
    if (!SLUG_REGEX.test(slug.trim())) {
      setErrorMsg('O slug deve conter apenas letras minúsculas, números e hífens.');
      return;
    }
    if (!isSafeHttpUrl(websiteUrl)) {
      setErrorMsg('Informe uma URL de site válida começando com https:// ou http://.');
      return;
    }
    if (demoUrl.trim() && !isSafeHttpUrl(demoUrl)) {
      setErrorMsg('A URL de demonstração deve começar com https:// ou http://.');
      return;
    }

    const highlights = [highlight1, highlight2, highlight3]
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    setBusy(true);
    try {
      const { store } = await createFounderStore({
        name: name.trim(),
        slug: slug.trim(),
        streetId,
        lotIndex,
        category: category.trim() || 'SaaS',
        accentColor,
        facadeStyle,
        tagline: tagline.trim(),
        description: description.trim(),
        highlights,
        websiteUrl: websiteUrl.trim(),
        demoUrl: demoUrl.trim() || null,
        outdoorTagline: outdoorTagline.trim() || null,
        profileTags,
        couponCode: features.coupons ? couponCode.trim() || null : null,
        couponDescription: features.coupons ? couponDescription.trim() || null : null,
        productStage: productStage || null,
        whatILearned: whatILearned.trim() || null,
        whereImStuck: whereImStuck.trim() || null,
        partnershipOffer: partnershipOffer.trim() || null,
        partnershipSeek: partnershipSeek.trim() || null,
      });

      if (logoFile) {
        await uploadStoreLogo(store.id, logoFile);
      }

      markLotReserved(lotIndex, streetId);
      socketClient.notifyTownStoresChanged();

      const [town, myStores] = await Promise.all([
        fetchTownState().catch(() => null),
        fetchFounderStores().catch(() => null),
      ]);
      if (town) applyTownState(town);
      if (myStores) setFounderStoresCount(myStores.length);

      setCreatedStoreName(store.name);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível cadastrar a loja.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-store-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="create-store-title" className="text-lg font-bold text-white">
              + Cadastrar SaaS na Rua 1
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Seu lote fica reservado imediatamente e sua loja entra na fila de aprovação (meta de
              48 h).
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

        {createdStoreName ? (
          <div className="mt-5 space-y-4 rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-5">
            <h3 className="text-base font-bold text-emerald-200">
              {createdStoreName} enviada para revisão!
            </h3>
            <p className="text-xs leading-relaxed text-emerald-100/90">
              O lote escolhido já está reservado na Rua Vendas &amp; Marketing. Assim que a equipe
              aprovar (meta 48 h), sua fachada aparece ao vivo na cidade com o selo{' '}
              <strong>Recém-inaugurado</strong>!
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-200"
              >
                Voltar à cidade
              </button>
              <button
                type="button"
                onClick={() => openModal('founder_dashboard')}
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                Abrir Painel do Founder
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {errorMsg ? (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/50 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
              >
                {errorMsg}
              </p>
            ) : null}

            {/* Seletor das 4 ruas + lotes + estilo de fachada */}
            <div className="space-y-3">
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Escolha o distrito / rua
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {ALL_STREETS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        setStreetId(st.id);
                        setLotIndex(null);
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
                        streetId === st.id
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {st.shortName}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Escolha um lote livre
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {ALL_LOTS.filter((l) => l.streetId === streetId).map((lot) => {
                    const occupant = townStores.find(
                      (s) => s.streetId === streetId && s.lotIndex === lot.lotIndex,
                    );
                    const isUnlocked =
                      lot.blockIndex === 0 ||
                      unlockedBlocks.some(
                        (b) => b.streetId === streetId && b.blockIndex === lot.blockIndex,
                      );
                    const isReserved =
                      !occupant && reservedLotKeys.includes(`${streetId}:${lot.lotIndex}`);
                    const disabled = !isUnlocked || Boolean(occupant) || isReserved;
                    const selected = lotIndex === lot.lotIndex;

                    return (
                      <button
                        key={`${lot.streetId}:${lot.lotIndex}`}
                        type="button"
                        disabled={disabled}
                        onClick={() => setLotIndex(lot.lotIndex)}
                        className={`flex flex-col items-start rounded-xl border p-2 text-left text-[11px] transition ${
                          disabled
                            ? 'cursor-not-allowed border-slate-800 bg-slate-950/40 text-slate-500'
                            : selected
                              ? 'border-sky-400 bg-sky-500/15 text-white'
                              : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-400'
                        }`}
                      >
                        <span className="font-bold">Lote {lot.lotIndex + 1}</span>
                        <span className="mt-0.5 truncate text-[10px]">
                          {!isUnlocked
                            ? 'Em breve'
                            : occupant
                              ? occupant.name
                              : isReserved
                                ? 'Reservado'
                                : 'Livre +'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Estilo de fachada
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFacadeStyle('brick')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      facadeStyle === 'brick'
                        ? 'border-sky-400 bg-sky-500/15 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    🧱 Loja Urbana de Tijolo
                  </button>
                  <button
                    type="button"
                    onClick={() => setFacadeStyle('corporate_tower')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      facadeStyle === 'corporate_tower'
                        ? 'border-sky-400 bg-sky-500/15 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    🏢 Torre Corporativa de Vidro
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="store-name" className="block text-xs font-medium text-slate-200">
                  Nome do SaaS *
                </label>
                <input
                  id="store-name"
                  type="text"
                  required
                  maxLength={STORE_NAME_MAX_LENGTH}
                  value={name}
                  onChange={(event) => handleNameChange(event.target.value)}
                  placeholder="Ex.: LeadsFlow"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="store-slug" className="block text-xs font-medium text-slate-200">
                  Endereço público (/loja/slug) *
                </label>
                <input
                  id="store-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={(event) => {
                    setSlugTouched(true);
                    setSlug(event.target.value.toLowerCase());
                  }}
                  placeholder="leadsflow"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="store-cat" className="block text-xs font-medium text-slate-200">
                  Categoria *
                </label>
                <input
                  id="store-cat"
                  type="text"
                  required
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-200">Cor da fachada</span>
                <div className="mt-1.5 flex items-center gap-2">
                  {COLOR_PRESETS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setAccentColor(color)}
                      aria-label={`Selecionar cor ${color}`}
                      className={`h-6 w-6 rounded-full border-2 ${
                        accentColor === color ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Cor personalizada"
                    value={accentColor}
                    onChange={(event) => setAccentColor(event.target.value)}
                    className="h-6 w-8 cursor-pointer rounded border border-slate-700 bg-transparent"
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="flex justify-between">
                <label htmlFor="store-tagline" className="text-xs font-medium text-slate-200">
                  Frase de valor *
                </label>
                <span className="font-mono text-[11px] text-slate-400">
                  {tagline.length}/{STORE_TAGLINE_MAX_LENGTH}
                </span>
              </div>
              <input
                id="store-tagline"
                type="text"
                required
                maxLength={STORE_TAGLINE_MAX_LENGTH}
                value={tagline}
                onChange={(event) => setTagline(event.target.value)}
                placeholder="Ex.: Feche mais vendas B2B com cadência automática."
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="store-desc" className="block text-xs font-medium text-slate-200">
                Descrição do produto *
              </label>
              <textarea
                id="store-desc"
                required
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Explique o problema que seu SaaS resolve e para quem ele é ideal..."
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                aria-label="Diferencial 1"
                value={highlight1}
                onChange={(event) => setHighlight1(event.target.value)}
                placeholder="Diferencial 1 (O que agrega)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
              <input
                type="text"
                aria-label="Diferencial 2"
                value={highlight2}
                onChange={(event) => setHighlight2(event.target.value)}
                placeholder="Diferencial 2"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
              <input
                type="text"
                aria-label="Diferencial 3"
                value={highlight3}
                onChange={(event) => setHighlight3(event.target.value)}
                placeholder="Diferencial 3"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="store-web" className="block text-xs font-medium text-slate-200">
                  URL do site oficial *
                </label>
                <input
                  id="store-web"
                  type="url"
                  required
                  value={websiteUrl}
                  onChange={(event) => setWebsiteUrl(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="store-demo" className="block text-xs font-medium text-slate-200">
                  URL de demo / vídeo (opcional)
                </label>
                <input
                  id="store-demo"
                  type="url"
                  value={demoUrl}
                  onChange={(event) => setDemoUrl(event.target.value)}
                  placeholder="https://demo.meusaas.com"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="flex justify-between">
                  <label htmlFor="store-outdoor" className="text-xs font-medium text-slate-200">
                    Frase curta de outdoor
                  </label>
                  <span className="font-mono text-[11px] text-slate-400">
                    {outdoorTagline.length}/{STORE_OUTDOOR_MAX_LENGTH}
                  </span>
                </div>
                <input
                  id="store-outdoor"
                  type="text"
                  maxLength={STORE_OUTDOOR_MAX_LENGTH}
                  value={outdoorTagline}
                  onChange={(event) => setOutdoorTagline(event.target.value)}
                  placeholder="Ex.: CRM sem planilhas!"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-200">Tags de perfil</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {STORE_PROFILE_TAGS.map((tag) => {
                    const active = profileTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTag(tag)}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                          active
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : 'border-slate-700 bg-slate-950 text-slate-300'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {features.coupons ? (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="store-coupon-desc"
                    className="block text-xs font-medium text-slate-200"
                  >
                    Descrição pública do cupom (opcional)
                  </label>
                  <input
                    id="store-coupon-desc"
                    type="text"
                    value={couponDescription}
                    onChange={(event) => setCouponDescription(event.target.value)}
                    placeholder="Ex.: 20% off nos 3 primeiros meses"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="store-coupon-code"
                    className="block text-xs font-medium text-slate-200"
                  >
                    Código do cupom (só revelado ao resgatar logado)
                  </label>
                  <input
                    id="store-coupon-code"
                    type="text"
                    value={couponCode}
                    onChange={(event) => setCouponCode(event.target.value)}
                    placeholder="Ex.: SAASTOWN20"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>
            ) : null}

            {/* 1.3 Apresentação para a Comunidade (opcional) */}
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-slate-950/60 p-3">
              <div>
                <p className="text-xs font-semibold text-emerald-200">
                  Apresentação para a Comunidade (opcional)
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Conte em que fase está, o que aprendeu e como podemos trocar parcerias. Passa pela
                  mesma moderação da loja.
                </p>
              </div>
              <div>
                <label
                  htmlFor="store-product-stage"
                  className="block text-xs font-medium text-slate-200"
                >
                  Fase do produto
                </label>
                <select
                  id="store-product-stage"
                  value={productStage}
                  onChange={(event) => setProductStage(event.target.value as ProductStage | '')}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                >
                  <option value="">Não informar</option>
                  {PRODUCT_STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {PRODUCT_STAGE_LABELS[stage]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="store-what-learned"
                    className="block text-xs font-medium text-slate-200"
                  >
                    O que aprendi (máx. {STORE_PRESENTATION_LONG_MAX})
                  </label>
                  <textarea
                    id="store-what-learned"
                    rows={2}
                    maxLength={STORE_PRESENTATION_LONG_MAX}
                    value={whatILearned}
                    onChange={(event) => setWhatILearned(event.target.value)}
                    placeholder="Compartilhe um aprendizado real..."
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="store-where-stuck"
                    className="block text-xs font-medium text-slate-200"
                  >
                    Onde estou travado (máx. {STORE_PRESENTATION_LONG_MAX})
                  </label>
                  <textarea
                    id="store-where-stuck"
                    rows={2}
                    maxLength={STORE_PRESENTATION_LONG_MAX}
                    value={whereImStuck}
                    onChange={(event) => setWhereImStuck(event.target.value)}
                    placeholder="Qual desafio você quer trocar ideia?"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="store-partner-offer"
                    className="block text-xs font-medium text-slate-200"
                  >
                    O que ofereço em parcerias (máx. {STORE_PRESENTATION_PARTNERSHIP_MAX})
                  </label>
                  <textarea
                    id="store-partner-offer"
                    rows={2}
                    maxLength={STORE_PRESENTATION_PARTNERSHIP_MAX}
                    value={partnershipOffer}
                    onChange={(event) => setPartnershipOffer(event.target.value)}
                    placeholder="Ex.: indicação mútua, co-marketing..."
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="store-partner-seek"
                    className="block text-xs font-medium text-slate-200"
                  >
                    O que procuro em parcerias (máx. {STORE_PRESENTATION_PARTNERSHIP_MAX})
                  </label>
                  <textarea
                    id="store-partner-seek"
                    rows={2}
                    maxLength={STORE_PRESENTATION_PARTNERSHIP_MAX}
                    value={partnershipSeek}
                    onChange={(event) => setPartnershipSeek(event.target.value)}
                    placeholder="Ex.: agências, integrações, beta testers..."
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="store-logo" className="block text-xs font-medium text-slate-200">
                Logo da marca (opcional — PNG ou WEBP até 512 KB; SVG não é aceito)
              </label>
              <input
                id="store-logo"
                type="file"
                accept="image/png,image/webp"
                onChange={handleLogoChange}
                className="mt-1 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sky-200 hover:file:bg-slate-700"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-sky-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {busy ? 'Enviando...' : 'Enviar para aprovação'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
