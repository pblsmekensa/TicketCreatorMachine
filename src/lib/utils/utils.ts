import { proxyGet } from './api';

export const isLoggedIn = async (redirectOn401?: boolean) => {
	try {
		const res: any = await proxyGet({ path: 'auth', ep: 'isLoggedIn' }, { redirectOn401 });
		if (!res?.['user.Info']['specific_permissions']) return false;
		return res;
	} catch (e) {
		return false;
	}
};

