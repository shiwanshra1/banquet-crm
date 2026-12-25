import { useCallback, useState } from 'react';
import { useToast } from '@/components/Toast';
import { ApiFail, STOPPED } from './api';

/** Runs a save: busy flag, per-field errors from the API (shown under inputs, which shake), error toast. */
export function useSubmit() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
      setBusy(true);
      setFields({});
      try {
        const r = await fn();
        if (ok) toast({ message: ok });
        return r;
      } catch (e) {
        if (e instanceof ApiFail && e.code === STOPPED) return undefined;
        if (e instanceof ApiFail) {
          setFields(e.fields);
          toast({ message: e.message, tone: 'error' });
        } else toast({ message: 'Something went wrong.', tone: 'error' });
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { busy, fields, setFields, run };
}
