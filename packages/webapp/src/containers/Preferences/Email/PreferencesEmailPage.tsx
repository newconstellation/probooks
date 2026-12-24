import { useEffect } from 'react';
import styled from 'styled-components';
import { PreferencesPageLoader } from '../PreferencesPageLoader';
import { PreferencesEmailForm } from './PreferencesEmailForm';
import { Card } from '@/components';
import { useMailSettings } from '@/hooks/query';
import { useChangePreferencesPageTitle } from '@/hooks/state';

/**
 * Preferences - the email account this company sends its invoices from.
 */
export function PreferencesEmailPage() {
  const changePageTitle = useChangePreferencesPageTitle();
  const { data: settings, isLoading, isError } = useMailSettings();

  useEffect(() => {
    changePageTitle('Email');
  }, [changePageTitle]);

  return (
    <EmailCard>
      {isLoading && <PreferencesPageLoader />}
      {isError && <p>You need the Preferences permission to see this page.</p>}
      {settings && <PreferencesEmailForm settings={settings} />}
    </EmailCard>
  );
}

const EmailCard = styled(Card)`
  max-width: 700px;
  margin: 20px;
  padding: 25px;
`;
