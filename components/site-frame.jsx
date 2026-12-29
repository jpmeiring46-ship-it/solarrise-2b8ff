'use client';
import { usePathname } from 'next/navigation';

/** Wraps the starter pages in their header and footer. The rack app fills the whole window instead. */
export function SiteFrame({ header, footer, children }) {
    if (usePathname()?.startsWith('/racks')) return children;
    return (
        <div className="flex flex-col min-h-screen px-6 bg-noise sm:px-12">
            <div className="flex flex-col w-full max-w-5xl mx-auto grow">
                {header}
                <main className="grow">{children}</main>
                {footer}
            </div>
        </div>
    );
}
