import { NextResponse } from 'next/server';
import data from 'data/dark-jokes.json';

export const dynamic = 'force-dynamic'; // Otherwise, Next.js will cache this handler's output

export async function GET(request) {
    const exclude = Number(new URL(request.url).searchParams.get('exclude'));
    let id = Math.floor(Math.random() * data.length);
    if (data.length > 1 && id === exclude) {
        id = (id + 1) % data.length;
    }
    return NextResponse.json({ id, ...data[id] });
}
