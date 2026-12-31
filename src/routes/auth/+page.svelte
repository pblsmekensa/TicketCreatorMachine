<script lang="ts">
	import '../form.css';
	import Load from '#lib/components/load.svelte';
	import { onMount, tick } from 'svelte';
	import Logo from '#lib/assets/logo.png';
	import { isLoggedIn } from '#lib/utils/utils.ts';
	import { proxyGet, proxyPost, ApiError } from '#lib/utils/api.ts';

	let windowLoading = $state(true);
	let showPassword = $state(false);
	let pwd = $state('');
	let usn = $state('');
	let inputError = $state('');
	let isLoading = $state(false);
	let step = $state(1);
	let usnInput = $state<HTMLInputElement>();
	let pwdInput = $state<HTMLInputElement>();

	const goTo = async (n: number) => {
		step = n;
		pwd = '';
		inputError = '';
		showPassword = false;
		await tick();
		(n === 1 ? usnInput : pwdInput)?.focus();
	};

	onMount(async () => {
		const log = await isLoggedIn();
		if (log) return (window.location.href = '/');
		windowLoading = false;
	});

	const checkUser = async () => {
		isLoading = true;
		inputError = '';
		try {
			const { exists } = await proxyGet<{ exists: boolean }>({
				path: 'auth',
				ep: 'checkUser',
				username: usn
			});
			isLoading = false;
			if (!exists) {
				inputError = 'Username tidak ditemukan';
				return;
			}
			await goTo(2);
		} catch {
			isLoading = false;
			inputError = 'Gagal memeriksa username, coba lagi';
		}
	};

	const auth = async (e: Event) => {
		e.preventDefault();
		if (isLoading) return;
		if (step === 1) return checkUser();
		isLoading = true;
		inputError = '';
		try {
			await proxyPost(
				{ path: 'auth', ep: 'signIn' },
				{ pwd, username: usn, app: 'ticm' },
				{ redirectOn401: false }
			);
			window.location.href = '/';
		} catch (err) {
			inputError =
				err instanceof ApiError && err.status === 401
					? 'Kata sandi salah'
					: 'Something went wrong...';
			isLoading = false;
		}
	};
</script>

<svelte:head>
	<title>Masuk - Ticket Creator Machine</title>
	<meta name="description" content="Masuk - Ticket Creator Machine" />
</svelte:head>

{#if windowLoading}
	<Load />
{:else}
<<<<<<< ours
	<main class="gform">
		<div class="shell">
=======

	<main class="gform">
		<div class="shell">

>>>>>>> theirs
			<form class="card" method="post" onsubmit={auth} aria-busy={isLoading}>
				{#if isLoading}<div class="bar"></div>{/if}

				<img class="logo" src={Logo} alt="Logo SMKN 1 Blitar" />

				<div class="intro">
					<h1>{step === 1 ? 'Masuk' : 'Selamat datang'}</h1>
					{#if step === 1}
						<p>Gunakan akun panitia untuk membuka Ticket Creator Machine.</p>
					{:else}
						<button type="button" class="chip" disabled={isLoading} onclick={() => goTo(1)}>
							<i class="ri-account-circle-line"></i>{usn}<i class="ri-arrow-down-s-line"></i>
						</button>
					{/if}
				</div>

				<div class="side">
					<div class="step" hidden={step !== 1}>
						<label class="field" class:invalid={step === 1 && inputError}>
							<input
								name="username"
								disabled={isLoading}
								oninput={() => (inputError = '')}
								autocomplete="username"
								autocapitalize="off"
								spellcheck="false"
								placeholder=" "
								required={step === 1}
								bind:this={usnInput}
								bind:value={usn}
							/>
							<span>Username</span>
						</label>
						{#if step === 1 && inputError}
							<p class="error" role="alert"><i class="ri-error-warning-fill"></i>{inputError}</p>
						{/if}
						<p class="hint">Kredensial dapat dilihat melalui spreadsheet.</p>
					</div>

					<div class="step" hidden={step !== 2}>
						<label class="field" class:invalid={inputError}>
							<input
								name="password"
								type={showPassword ? 'text' : 'password'}
								autocomplete="current-password"
								placeholder=" "
								required={step === 2}
								disabled={isLoading}
								bind:this={pwdInput}
								bind:value={pwd}
							/>
							<span>Kata sandi</span>
						</label>
						{#if inputError}
							<p class="error" role="alert"><i class="ri-error-warning-fill"></i>{inputError}</p>
						{/if}
						<label class="show">
							<input type="checkbox" disabled={isLoading} bind:checked={showPassword} />Tampilkan
							sandi
						</label>
					</div>

					<button class="next" type="submit" disabled={isLoading}>
						{step === 1 ? 'Berikutnya' : 'Masuk'}
					</button>
				</div>
			</form>
		</div>
	</main>
{/if}
