import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import './globals.css';
import './studio.css';

export const metadata = { title: 'Winner Finder · Morocco', description: 'Product discovery and cash-on-delivery research for Morocco.', robots: { index: false, follow: false } };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#f6f7fa' };

export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
