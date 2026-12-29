import { refuse, store } from 'lib/racks/server';

export const dynamic = 'force-dynamic';
const ID = /^[\w-]{1,80}$/;

export async function GET(request, { params }) {
    const refusal = refuse(request);
    if (refusal) return refusal;
    const { id } = await params;
    const data = ID.test(id) ? await store().get(`photo/${id}`) : null;
    return data ? Response.json({ data }) : Response.json({ error: 'not found' }, { status: 404 });
}

export async function PUT(request, { params }) {
    const refusal = refuse(request);
    if (refusal) return refusal;
    const { id } = await params;
    const { data } = await request.json().catch(() => ({}));
    if (!ID.test(id) || typeof data !== 'string' || data.length > 4_000_000 || !/^data:image\/(jpeg|png|webp);base64,/.test(data))
        return Response.json({ error: 'bad photo' }, { status: 400 });
    await store().set(`photo/${id}`, data);
    return Response.json({ ok: true });
}
