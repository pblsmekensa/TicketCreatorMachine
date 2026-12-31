<script lang="ts">
	import Logo from '../assets/logo.png';
	import { proxyPost } from '#lib/utils/api.ts';
	import { onMount } from 'svelte';
	import { isLoggedIn } from '#lib/utils/utils.ts';

	let open = $state(false);
	let root = $state<HTMLElement>();
	let loggingOut = $state(false);
	let loggedIn = $state(false);

	const close = () => {
		if (!loggingOut) open = false;
	};

	function onWindowClick(e: MouseEvent) {
		if (open && root && !root.contains(e.target as Node)) close();
	}

	function onWindowKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') close();
	}

	async function logout() {
		if (loggingOut) return;
		loggingOut = true;
		try {
			await proxyPost({ path: 'auth', ep: 'signOut' });
			window.location.href = '/auth';
		} catch (e) {
			alert(e instanceof Error ? e.message : 'Gagal keluar');
			loggingOut = false;
		}
	}

	onMount(async () => {
		try {
			loggedIn = Boolean(await isLoggedIn());
		} catch {
			loggedIn = false;
		}
	});
</script>

<svelte:window onclick={onWindowClick} onkeydown={onWindowKeydown} />

<section class="navbar">
	<a href="/" class="nav-inner">
		<img src={Logo} alt="Logo SMKN 1 Blitar" />
		<h1>PBL Smekensa</h1>
	</a>

	{#if loggedIn}
		<div class="user" bind:this={root}>
			<button
				type="button"
				class="user-btn"
				aria-label="Menu pengguna"
				aria-haspopup="menu"
				aria-expanded={open}
				onclick={() => (open = !open)}
			>
				<i class="ri-user-3-line"></i>
			</button>

			{#if open}
				<div class="dropdown" role="menu">
					<button type="button" role="menuitem" disabled={loggingOut} onclick={logout}>
						<i class={loggingOut ? 'ri-loader-4-line spin' : 'ri-logout-box-r-line'}></i>
						{loggingOut ? 'Keluar...' : 'Keluar'}
					</button>
				</div>
			{/if}
		</div>
	{/if}
</section>

<style>
	.navbar {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 20px;
		background: var(--color-bg);
		border-bottom: 1px solid var(--color-border);
	}

	.nav-inner {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 0;
		color: var(--color-on-dark);
		text-decoration: none;
	}

	.nav-inner img {
		height: 40px;
		width: auto;
	}

	.nav-inner h1 {
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1;
	}

	.user {
		position: relative;
	}

	.user-btn {
		padding: 7px;
		border: 0;
		background: none;
		color: var(--color-on-dark);
		font-size: 20px;
		cursor: pointer;
	}

	.user-btn:focus-visible,
	.dropdown button:focus-visible {
		outline: 2px solid var(--color-link);
		outline-offset: -2px;
		border-radius: 8px;
	}

	.dropdown {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		min-width: 200px;
		padding: 6px;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: 14px;
		box-shadow: 0 12px 32px rgb(0 0 0 / 0.4);
		transform-origin: top right;
		animation: pop 0.12s ease-out;
	}

	.dropdown button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 44px;
		padding: 0 12px;
		background: none;
		border: 0;
		border-radius: 10px;
		color: var(--color-danger);
		font-size: 0.95rem;
		cursor: pointer;
	}

	.dropdown button:hover {
		background: color-mix(in srgb, var(--color-on-dark) 8%, transparent);
	}

	.dropdown button:disabled {
		opacity: 0.7;
		cursor: not-allowed;
	}

	.dropdown i {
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

	@keyframes pop {
		from {
			opacity: 0;
			transform: scale(0.95);
		}
	}

	@media (max-width: 600px) {
		.user {
			position: static;
		}

		.dropdown {
			top: 100%;
			left: 12px;
			right: 12px;
			margin-top: 8px;
		}
	}
</style>
