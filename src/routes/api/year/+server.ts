import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = () => {
	const year = new Intl.DateTimeFormat('en', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric'
	}).format();

	return json({ year: Number(year) });
};
