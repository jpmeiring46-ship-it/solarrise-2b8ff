import { cleanDoc } from 'lib/racks/model';
import { refuse, store } from 'lib/racks/server';

export const dynamic = 'force-dynamic';
const read = async () => (await store().get('doc', { type: 'json' })) || { rev: 0, doc: null };

export async function GET(request) {
    return refuse(request) || Response.json(await read());
}

export async function PUT(request) {
    const refusal = refuse(request);
    if (refusal) return refusal;
    let doc, baseRev;
    try {
        const body = await request.json();
        doc = cleanDoc(body.doc);
        baseRev = body.baseRev;
    } catch {
        return Response.json({ error: 'bad document' }, { status: 400 });
    }
    // Someone else saved since this browser last read: hand back theirs instead of overwriting it.
    const now = await read();
    if (now.rev !== baseRev) return Response.json(now, { status: 409 });
    const rev = now.rev + 1;
    await store().setJSON('doc', { rev, doc });
    return Response.json({ rev });
}
