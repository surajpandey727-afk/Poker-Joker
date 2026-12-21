import { useEffect } from 'react';
import { ToastProvider } from './components/ui';
import { apiUrl, bootValue, isGasHosted } from './lib/api';
import { useRoute } from './lib/router';
import { CreateTable, JoinTable } from './screens/CreateJoin';
import { Home } from './screens/Home';
import { LoanDetail, Loans } from './screens/Loans';
import { Settings } from './screens/Settings';
import { Summary } from './screens/Summary';
import { TableScreen } from './screens/table/TableScreen';

function Screen() {
  const [page, a, b] = useRoute();
  if (!apiUrl() && page !== 'settings') return <Settings />;
  switch (page) {
    case 'create':
      return <CreateTable />;
    case 'join':
      return <JoinTable key={a ?? ''} initialCode={a} />;
    case 't':
      return a ? <TableScreen key={a} code={a.toUpperCase()} fresh={b === 'new'} /> : <Home />;
    case 'summary':
      return a ? <Summary code={a.toUpperCase()} /> : <Home />;
    case 'loans':
      return a ? <LoanDetail id={a} /> : <Loans />;
    case 'settings':
      return <Settings />;
    default:
      return <Home />;
  }
}

export default function App() {
  useEffect(() => {
    const join = bootValue('join');
    if (isGasHosted() && /^[A-Z0-9]{6}$/.test(join) && !location.hash) location.hash = `#/join/${join}`;
    if (!isGasHosted() && 'serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  }, []);
  return (
    <ToastProvider>
      <Screen />
    </ToastProvider>
  );
}
