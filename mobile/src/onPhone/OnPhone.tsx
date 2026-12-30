import { useAuth } from '@clerk/expo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from 'react';
import { setDataSource } from '../api';
import { changeOnPhone, phoneSource, usePhoneData } from './store';

const newQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });

/** Apart, so that what is on the phone and what is a family's never mix. */
const familyQueries = newQueryClient();
const phoneQueries = newQueryClient();

const OnPhoneContext = createContext(false);

/** Whether the app is used without an account, with everything kept on this phone. */
export const useOnPhone = () => useContext(OnPhoneContext);

/** Reads and saves on this phone for someone without an account, and on the server otherwise. */
export function DataSourceProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const data = usePhoneData();
  // Without a connection it isn't known who is signed in, only who was.
  const signedIn = isLoaded ? isSignedIn : (data?.signedIn ?? true);
  const onPhone = data !== null && !signedIn;

  // Before the screens under it start to load.
  useLayoutEffect(() => {
    setDataSource(onPhone ? phoneSource : null);
  }, [onPhone]);

  useEffect(() => {
    if (isLoaded && data && data.signedIn !== isSignedIn) changeOnPhone({ signedIn: isSignedIn });
  }, [data, isLoaded, isSignedIn]);

  const empty = data === null;
  useEffect(() => {
    if (empty) phoneQueries.clear();
  }, [empty]);

  return (
    <OnPhoneContext.Provider value={onPhone}>
      <QueryClientProvider client={onPhone ? phoneQueries : familyQueries}>
        {children}
      </QueryClientProvider>
    </OnPhoneContext.Provider>
  );
}
