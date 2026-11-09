'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from './card';

export function DarkJoke() {
    const [joke, setJoke] = useState(null);
    const [revealed, setRevealed] = useState(false);
    const [loading, setLoading] = useState(false);

    const fetchJoke = useCallback(async (excludeId) => {
        setLoading(true);
        try {
            const query = excludeId != null ? `?exclude=${excludeId}` : '';
            const response = await fetch(`/jokes/random${query}`, { cache: 'no-store' });
            setJoke(await response.json());
            setRevealed(false);
        } catch (error) {
            console.log(error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchJoke();
    }, [fetchJoke]);

    return (
        <Card className="max-w-xl">
            {joke ? (
                <>
                    <h3 className="text-neutral-900">{joke.setup}</h3>
                    <p className={`mt-4 text-lg transition-opacity ${revealed ? 'opacity-100' : 'opacity-0'}`}>
                        {joke.punchline}
                    </p>
                    <div className="flex flex-wrap gap-3 mt-6">
                        {!revealed && (
                            <button className="btn" onClick={() => setRevealed(true)}>
                                Reveal punchline
                            </button>
                        )}
                        <button className="btn" disabled={loading} onClick={() => fetchJoke(joke.id)}>
                            {loading ? 'Digging...' : 'Another one'}
                        </button>
                    </div>
                </>
            ) : (
                <>Loading...</>
            )}
        </Card>
    );
}
