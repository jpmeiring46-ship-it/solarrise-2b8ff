import '../styles/globals.css';
import { Footer } from '../components/footer';
import { Header } from '../components/header';
import { SiteFrame } from '../components/site-frame';

export const metadata = {
    title: {
        template: '%s | Netlify',
        default: 'Netlify Starter'
    }
};

export default function RootLayout({ children }) {
    return (
        <html lang="en">
            <head>
                <link rel="icon" href="/favicon.svg" sizes="any" />
            </head>
            <body className="antialiased text-white bg-blue-900">
                <SiteFrame header={<Header />} footer={<Footer />}>
                    {children}
                </SiteFrame>
            </body>
        </html>
    );
}
