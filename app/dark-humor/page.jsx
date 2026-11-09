import { DarkJoke } from 'components/dark-joke';

export const metadata = {
    title: 'Dark Humor'
};

export default function Page() {
    return (
        <>
            <h1 className="mb-8">Dark Humor on Demand</h1>
            <p className="mb-12">Morbid one-liners about death, doctors and the afterlife. Click for another whenever you need one.</p>
            <div className="flex justify-center">
                <DarkJoke />
            </div>
        </>
    );
}
