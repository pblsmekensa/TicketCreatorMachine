<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import QRCode from 'qrcode';
	import JSZip from 'jszip';
	import Load from '#lib/components/load.svelte';
	import { isLoggedIn } from '#lib/utils/utils.ts';
	import { proxyGet, proxyPost } from '#lib/utils/api.ts';
	import Navbar from '#lib/components/navbar.svelte';

	const DEFAULT_TEMPLATE = '/ticket-template.png';
	const ALLOWED_TYPES = ['image/png', 'image/webp'];

	const DEFAULTS = {
		fontFamily: 'Arial',
		bold: true,
		textColor: '#ffffff',
		strokeColor: '#000000',
		strokeWidth: 0,
		fontSize: 12,
		textY: 90,
		maxTextWidth: 20,
		qrSize: 61,
		qrX: 72.8,
		qrY: 11,
		qrMargin: 1,
		qrDark: '#000000',
		qrLight: '#ffffff',
		qrErrorLevel: 'M' as 'L' | 'M' | 'Q' | 'H',
		qrBorderColor: '#ffffff',
		qrBorderWidth: 0
	};
	type Settings = typeof DEFAULTS;
	type Entry = { name: string; qr: string };

	let settings = $state<Settings>({ ...DEFAULTS });
	let settingsLoaded = $state(false);
	let checking = $state(true);
	let status = $state('');
	let isFinal = $state(false);

	let lastJson = JSON.stringify(DEFAULTS);
	let saveTimer: ReturnType<typeof setTimeout>;
	let saving: Promise<unknown> = Promise.resolve();

	let checkingFinal = $state(false);
	type Ticket = { id: string; nama: string; kelas: string };
	let tickets = $state<Ticket[]>([]);
	let ticketsLoading = $state(true);
	let ticketsError = $state('');
	let selected = $state('');
	let loading = $state(false);
	let progress = $state('');
	let result = $state.raw<{ blob: Blob; name: string } | null>(null);
	let error = $state('');
	let fetched = $state(0);
	let total = $state<number | null>(null);

	const fetchText = $derived(
		total === null ? 'Mengambil data tiket...' : `Mengambil data tiket... ${fetched}/${total}`
	);

	let templateImg = $state<HTMLImageElement | null>(null);
	let templateName = $state('Default (static/ticket-template.png)');
	let previewCanvas = $state<HTMLCanvasElement | null>(null);
	let renderId = 0;

	const FONTS = [
		'Arial',
		'Helvetica',
		'Verdana',
		'Tahoma',
		'Trebuchet MS',
		'Georgia',
		'Times New Roman',
		'Courier New',
		'Impact'
	];

	const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, '').trim();
	let year = $state<number | null>(null);

	const classOf = (t: Ticket) => t.kelas.replace(/\s+/g, ' ').trim().toUpperCase();
	const toEntry = (t: Ticket): Entry => ({ name: `${t.nama} ${classOf(t)}`, qr: t.id });

	const classes = $derived(
		[...new Set(tickets.map(classOf))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
	);
	const chosen = $derived(selected ? tickets.filter((t) => classOf(t) === selected) : tickets);
	const entries = $derived(chosen.map(toEntry));

	function applySettings(stored: unknown) {
		if (!stored || typeof stored !== 'object') return;
		for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
			const value = (stored as Record<string, unknown>)[key];
			if (typeof value === typeof DEFAULTS[key]) {
				(settings as Record<string, unknown>)[key] = value;
			}
		}
	}

	async function loadYear() {
		const res = await fetch('/api/year');
		if (!res.ok) throw new Error('Gagal mengambil tahun, klik Muat ulang data.');
		year = ((await res.json()) as { year: number }).year;
	}

	async function loadSettings() {
		try {
			const res = await proxyGet<{ settings: unknown }>(
				{ path: 'configs', ep: 'getTicm' },
				{ redirectOn401: true }
			);
			if (res.settings) {
				applySettings(res.settings);
				lastJson = JSON.stringify($state.snapshot(settings));
			} else {
				// DB masih kosong: pindahkan pengaturan lama dari browser, jika ada
				applySettings(JSON.parse(localStorage.getItem('ticm') ?? 'null'));
			}
			settingsLoaded = true;
		} catch {
			// jangan menyimpan, supaya isi DB tidak tertimpa nilai default
			status = 'Gagal memuat pengaturan, perubahan tidak disimpan. Muat ulang halaman.';
		}
	}

	async function refreshInfo() {
		checkingFinal = true;
		error = '';
		try {
			const info = await proxyGet<{ isFinal: boolean }>(
				{ path: 'configs', ep: 'getInfo' },
				{ redirectOn401: true }
			);
			isFinal = info.isFinal;
		} catch (err) {
			error = err instanceof Error ? err.message : 'Terjadi kesalahan.';
		} finally {
			checkingFinal = false;
		}
	}

	// disimpan berurutan agar nilai lama tidak menimpa yang baru
	function saveSettings(value: Settings) {
		saving = saving.then(async () => {
			try {
				await proxyPost(
					{ path: 'configs', ep: 'setTicm' },
					{ settings: value },
					{ redirectOn401: true }
				);
				status = 'Pengaturan disimpan';
			} catch {
				lastJson = '';
				status = 'Gagal menyimpan pengaturan';
			}
		});
	}

	async function loadTickets() {
		ticketsLoading = true;
		ticketsError = '';
		fetched = 0;
		total = null;
		try {
			if (!year) await loadYear();
			const all: Ticket[] = [];
			let page = 1;
			let totalPages = 1;
			do {
				const res = await proxyGet<{ data: Ticket[]; total?: number; totalPages?: number }>(
					{ path: 'admin', ep: 'getTickets', type: 'TOTAL', year: Number(year), page, limit: 100 },
					{ redirectOn401: true }
				);
				all.push(...res.data);
				fetched = all.length;
				total = res.total ?? null;
				totalPages = res.totalPages ?? 1;
			} while (++page <= totalPages);
			tickets = all.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
			if (selected && !all.some((t) => classOf(t) === selected)) selected = '';
		} catch (e) {
			tickets = [];
			ticketsError = e instanceof Error ? e.message : 'Gagal memuat tiket';
		} finally {
			ticketsLoading = false;
		}
	}

	function loadImage(src: string) {
		return new Promise<HTMLImageElement>((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('Gagal memuat gambar template.'));
			img.src = src;
		});
	}

	onMount(async () => {
		if (!(await isLoggedIn())) return (window.location.href = '/auth');
		await loadSettings();
		void loadTickets();
		try {
			templateImg = await loadImage(DEFAULT_TEMPLATE);
		} catch {
			templateName = 'Belum ada template, silakan upload (PNG/WEBP).';
		}
		await refreshInfo();
		checking = false;
	});

	onDestroy(() => clearTimeout(saveTimer));

	async function onTemplateChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		if (!ALLOWED_TYPES.includes(file.type)) {
			alert('Format template harus PNG atau WEBP.');
			input.value = '';
			return;
		}

		const url = URL.createObjectURL(file);
		try {
			templateImg = await loadImage(url);
			templateName = file.name;
		} catch (err) {
			alert('Something went wrong...');
			input.value = '';
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	$effect(() => {
		const snapshot = $state.snapshot(settings) as Settings;
		if (!settingsLoaded) return;

		const json = JSON.stringify(snapshot);
		clearTimeout(saveTimer);
		if (json === lastJson) return;
		status = 'Menyimpan...';
		saveTimer = setTimeout(() => {
			lastJson = json;
			saveSettings(snapshot);
		}, 800);
	});

	function resetSettings() {
		Object.assign(settings, DEFAULTS);
	}

	function reset(type: string) {
		const i = confirm(
			`Apa Anda yakin ingin melakukan ini?\n${type === 'reload' ? 'reload hanya akan me-refresh halaman, pengaturan tidak terpengaruh' : 'reset pengaturan akan menghapus pengaturan Teks Nama dan Kode QR, halaman tidak akan reload'}`
		);
		if (i) {
			if (type === 'reload') return window.location.reload();
			if (type === 'settings') return resetSettings();
		}
	}

	async function makeQr(text: string, s: Settings, H: number) {
		const size = Math.max(10, Math.round((H * s.qrSize) / 100));
		const c = document.createElement('canvas');
		await QRCode.toCanvas(c, text, {
			width: size,
			margin: s.qrMargin,
			errorCorrectionLevel: s.qrErrorLevel,
			color: { dark: s.qrDark, light: s.qrLight }
		});
		return c;
	}

	function paint(
		canvas: HTMLCanvasElement,
		template: HTMLImageElement,
		name: string,
		qrCanvas: HTMLCanvasElement,
		s: Settings
	) {
		const W = template.naturalWidth;
		const H = template.naturalHeight;
		canvas.width = W;
		canvas.height = H;
		const ctx = canvas.getContext('2d')!;
		ctx.drawImage(template, 0, 0);

		// QR
		const qrSize = qrCanvas.width;
		const cx = (W * s.qrX) / 100;
		const qx = Math.round(cx - qrSize / 2);
		const qy = Math.round((H * s.qrY) / 100);
		ctx.drawImage(qrCanvas, qx, qy);

		// Border QR
		const bw = (H * s.qrBorderWidth) / 100;
		if (bw > 0) {
			ctx.strokeStyle = s.qrBorderColor;
			ctx.lineWidth = bw;
			ctx.strokeRect(qx + bw / 2, qy + bw / 2, qrSize - bw, qrSize - bw);
		}

		// Teks nama
		const weight = s.bold ? 'bold' : 'normal';
		let fontPx = (H * s.fontSize) / 100;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'alphabetic';
		ctx.lineJoin = 'round';
		ctx.font = `${weight} ${fontPx}px "${s.fontFamily}", sans-serif`;

		const maxW = (W * s.maxTextWidth) / 100;
		const textW = ctx.measureText(name).width;
		if (textW > maxW) {
			fontPx *= maxW / textW;
			ctx.font = `${weight} ${fontPx}px "${s.fontFamily}", sans-serif`;
		}

		const ty = (H * s.textY) / 100;
		if (s.strokeWidth > 0) {
			ctx.strokeStyle = s.strokeColor;
			ctx.lineWidth = (fontPx * s.strokeWidth) / 100;
			ctx.strokeText(name, cx, ty);
		}
		ctx.fillStyle = s.textColor;
		ctx.fillText(name, cx, ty);
	}

	$effect(() => {
		const img = templateImg;
		const canvas = previewCanvas;
		const s = $state.snapshot(settings) as Settings;
		const first = entries[0];
		const name = first?.name ?? 'NAMA SISWA X DPIB 1';
		const qr = first?.qr || 'PREVIEW';
		if (!img || !canvas) return;

		const id = ++renderId;
		makeQr(qr, s, img.naturalHeight)
			.then((qrCanvas) => {
				if (id !== renderId) return;
				paint(canvas, img, name, qrCanvas, s);
			})
			.catch(() => {});
	});

	function download(blob: Blob, filename: string) {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	async function fillZip(
		target: JSZip,
		list: Entry[],
		template: HTMLImageElement,
		s: Settings,
		onTick: () => void
	) {
		const used = new Set<string>();

		for (let i = 0; i < list.length; i++) {
			const { name, qr } = list[i];
			const qrCanvas = await makeQr(qr, s, template.naturalHeight);
			const canvas = document.createElement('canvas');
			paint(canvas, template, name, qrCanvas, s);

			const blob = await new Promise<Blob>((resolve, reject) =>
				canvas.toBlob(
					(b) => (b ? resolve(b) : reject(new Error('Gagal membuat gambar'))),
					'image/png'
				)
			);

			let file = safeName(name) || `tiket-${i + 1}`;
			if (used.has(file)) file = `${file} (${i + 1})`;
			used.add(file);

			target.file(`${file}.png`, blob);
			onTick();
		}
	}

	async function createTicket(templateImg: HTMLImageElement) {
		const s = $state.snapshot(settings) as Settings;
		const list = chosen;
		const label = selected;
		let done = 0;
		const tick = () => (progress = `Membuat ${++done}/${list.length} tiket...`);

		// satu folder per kelas di dalam ZIP
		const zip = new JSZip();
		for (const cls of label ? [label] : classes) {
			const group = list.filter((t) => classOf(t) === cls).map(toEntry);
			const target = label ? zip : zip.folder(safeName(cls) || 'TANPA KELAS')!;
			await fillZip(target, group, templateImg, s, tick);
		}

		const blob = await zip.generateAsync({ type: 'blob' });
		result = { blob, name: `${safeName(label) || `tiket-${year}`}.zip` };
		progress = `Selesai: ${list.length} tiket (${label || 'semua kelas'})`;
	}

	$effect(() => {
		$state.snapshot(settings);
		selected;
		templateImg;
		tickets;
		result = null;
		progress = '';
	});

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		error = '';
		progress = '';

		if (!templateImg) return (error = 'Template belum ada. Upload dulu (PNG/WEBP).');
		if (!entries.length) return (error = 'Belum ada tiket untuk dicetak.');

		loading = true;
		try {
			await refreshInfo();
			if (ticketsError) return (error = ticketsError);
			if (!isFinal)
				return alert(
					'Tiket belum difinalkan, silahkan finalkan tiket terlebih dahulu untuk mencetaknya kemudian.'
				);

			await createTicket(templateImg);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Terjadi kesalahan.';
			progress = '';
		} finally {
			loading = false;
		}
	}
</script>

<svelte:window onbeforeunload={(e) => loading && e.preventDefault()} />

{#snippet num(label: string, key: keyof Settings, min: number, max: number, step: number)}
	<label class="field">
		<span>{label}</span>
		<input type="number" {min} {max} {step} bind:value={settings[key] as number} />
	</label>
{/snippet}

{#snippet color(label: string, key: keyof Settings)}
	<label class="field">
		<span>{label}</span>
		<input type="color" bind:value={settings[key] as string} />
	</label>
{/snippet}

{#if checking}
	<Load />
{:else}
	<Navbar />

	<main>
		<section class="hero">
			<h1>Ticket Creator Machine</h1>
			<p>Mesin pembuat tiket otomatis</p>
		</section>

		<section class="container">
			<form onsubmit={handleSubmit}>
				<fieldset>
					<legend>Petunjuk Penggunaan</legend>
					<div class="desc">
						<p><b>Buka website ini di komputer/laptop untuk kemudahan akses</b></p>
						<p>1. Upload desain atau template tiket dibagian Template Tiket</p>
						<p>2. Pilih kelas, atau biarkan Semua kelas. Data diambil otomatis</p>
						<p>3. Sesuaikan penempatan nama dan QR kode pada bagian Teks Nama dan QR Code</p>
						<p>4. Jika sudah sesuai semua, tekan pada Buat Tiket</p>
					</div>
				</fieldset>

				<div class="sepa"></div>

				<fieldset id="temp">
					<legend>Template Tiket</legend>
					<input type="file" accept="image/png,image/webp" onchange={onTemplateChange} />
					<small>Dipakai: {templateName}</small>
				</fieldset>

				<fieldset>
					<legend>Data Tiket {year}</legend>
					<label class="field">
						<span>Kelas</span>
						<select bind:value={selected} disabled={ticketsLoading || loading}>
							<option value="">Semua kelas</option>
							{#each classes as c}<option value={c}>{c}</option>{/each}
						</select>
					</label>
					{#if ticketsError}
						<p class="error" role="alert">{ticketsError}</p>
					{:else if ticketsLoading}
						<small role="status">{fetchText}</small>
					{:else}
						<small role="status"
							>{tickets.length} tiket diambil, {entries.length} siap dicetak</small
						>
					{/if}
					<button type="button" onclick={loadTickets} disabled={ticketsLoading || loading}>
						Muat ulang data
					</button>
				</fieldset>

				<fieldset>
					<legend>Teks Nama</legend>
					<div class="grid">
						<label class="field">
							<span>Font</span>
							<select bind:value={settings.fontFamily}>
								{#each FONTS as f}<option value={f}>{f}</option>{/each}
							</select>
						</label>
						<label class="field check">
							<input type="checkbox" bind:checked={settings.bold} />
							<span>Bold</span>
						</label>
						{@render color('Warna teks', 'textColor')}
						{@render color('Warna stroke', 'strokeColor')}
						{@render num('Tebal stroke (% font)', 'strokeWidth', 0, 50, 1)}
						{@render num('Ukuran font (%)', 'fontSize', 1, 50, 0.5)}
						{@render num('Posisi Y teks (%)', 'textY', 0, 100, 0.5)}
						{@render num('Lebar maks teks (%)', 'maxTextWidth', 1, 100, 0.5)}
					</div>
				</fieldset>

				<fieldset>
					<legend>QR Code</legend>
					<div class="grid">
						{@render num('Ukuran (%)', 'qrSize', 5, 100, 0.5)}
						{@render num('Posisi X tengah (%)', 'qrX', 0, 100, 0.1)}
						{@render num('Posisi Y atas (%)', 'qrY', 0, 100, 0.5)}
						{@render num('Margin (modul)', 'qrMargin', 0, 10, 1)}
						{@render color('Warna QR', 'qrDark')}
						{@render color('Warna latar QR', 'qrLight')}
						{@render color('Warna border QR', 'qrBorderColor')}
						{@render num('Tebal border QR (%)', 'qrBorderWidth', 0, 20, 0.1)}
						<label class="field">
							<span>Error correction</span>
							<select bind:value={settings.qrErrorLevel}>
								<option value="L">L (rendah)</option>
								<option value="M">M</option>
								<option value="Q">Q</option>
								<option value="H">H (tinggi)</option>
							</select>
						</label>
					</div>
				</fieldset>

				{#if status}<p class="status" role="status">{status}</p>{/if}

				<div class="preview">
					<span>Preview</span>
					{#if templateImg}
						<canvas bind:this={previewCanvas}></canvas>
					{:else}
						<p>Upload template (PNG/WEBP) untuk melihat preview.</p>
					{/if}
				</div>

				<div class="submit">
					<div class="btn-list">
						<button
							type="button"
							onclick={() => {
								reset('reload');
							}}>Reload</button
						>
						<button
							type="button"
							onclick={() => {
								reset('settings');
							}}>Reset Pengaturan</button
						>
					</div>
					<div class="kanan">
						<div class="sub">
							{#if !isFinal}
								<div class="warn" role="status">
									<i class="ri-alert-line"></i>
									<div>
										<strong>Tiket belum difinalkan</strong>
										<span>Anda tidak diizinkan untuk mencetaknya</span>
									</div>
								</div>
								<button
									type="button"
									class="refresh"
									aria-label="Cek ulang status final"
									title="Cek ulang status final"
									disabled={checkingFinal}
									onclick={refreshInfo}
								>
									<i class="ri-refresh-line" class:spin={checkingFinal}></i>
								</button>
							{/if}

							<button
								type="submit"
								disabled={loading || ticketsLoading || !templateImg || !entries.length || !isFinal}
							>
								{loading ? 'Memproses...' : 'Buat Tiket'}
							</button>
							{#if result}
								<button type="button" onclick={() => result && download(result.blob, result.name)}>
									<i class="ri-download-2-line"></i> Unduh
								</button>
							{/if}
						</div>
						{#if ticketsLoading}
							<p class="progress">{fetchText}</p>
						{:else if progress}
							<p class="progress">{progress}</p>
						{:else if tickets.length <= 0}
							<p class="progress">
								tidak ada tiket untuk dicetak, pastikan sudah disinkron di spreadsheet
							</p>
						{:else if !templateImg}
							<p class="progress">belum ada template tiket yang ditambahkan</p>
						{/if}
						{#if loading}
							<p class="jangan" role="alert">
								<i class="ri-alert-line"></i> Jangan tutup halaman ini sebelum proses selesai!
							</p>
						{/if}
						{#if error}<p class="error">{error}</p>{/if}
					</div>
				</div>
			</form>
		</section>
	</main>

	<footer>Oleh PBLSmekensa</footer>
{/if}

<style>
	main .container .warn {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 16px 8px 12px;
		border: 1px solid color-mix(in srgb, var(--color-warning) 35%, transparent);
		border-radius: 999px;
		background: color-mix(in srgb, var(--color-warning) 12%, transparent);
		line-height: 1.3;

		i {
			font-size: 22px;
			color: var(--color-warning);
		}

		div {
			display: flex;
			flex-direction: column;
		}

		strong {
			font-size: 0.875rem;
			font-weight: 600;
			color: var(--color-warning);
		}

		span {
			font-size: 0.75rem;
			color: var(--color-neutral);
		}
	}

	main .container .refresh {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		font-size: 18px;
	}

	.spin {
		display: inline-block;
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	main .container .submit .kanan {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 8px;
		margin-left: auto;
		min-width: 0;
	}

	main .container .submit .kanan .sub {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 8px;
	}

	main .container .submit .kanan p {
		font-size: 13px;
		text-align: right;
		overflow-wrap: anywhere;
	}

	main .container .submit .kanan .jangan {
		color: var(--color-warning);
	}

	@media (max-width: 600px) {
		main .container .submit .kanan {
			width: 100%;
			align-items: stretch;
		}

		main .container .submit .kanan .sub .warn {
			flex: 1;
			min-width: 0;
		}

		main .container .submit .kanan .sub button[type='submit'] {
			width: 100%;
			min-height: 44px;
		}
	}
</style>
