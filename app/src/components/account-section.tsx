import { tr } from '@/lib/i18n';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, TextInput, View } from 'react-native';
import { Button } from '@/components/button';
import { Card } from '@/components/glass';
import { Icon } from '@/components/icon';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { availableProviders, deleteAccount, sendEmailCode, signInWithApple, signInWithGoogle, signOut, SignInCancelled, verifyEmailCode } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import type { AuthProvider } from '@/lib/types';
import { useApp } from '@/store/app';
import { radius, useTheme } from '@/theme';

const PROVIDER_LABEL: Record<AuthProvider, string> = { apple: 'Apple', google: 'Google', email: 'Email' };

/** Sign in so saved deals, the watchlist and preferences follow you to every phone. */
export function AccountSection() {
  const account = useApp((s) => s.account);
  return account ? <SignedIn /> : <SignedOut />;
}

function SignedOut() {
  const t = useTheme();
  const [providers, setProviders] = useState<AuthProvider[] | null>(null);
  const [busy, setBusy] = useState<AuthProvider | null>(null);

  useEffect(() => {
    void availableProviders().then(setProviders);
  }, []);

  const run = async (p: AuthProvider) => {
    setBusy(p);
    try {
      await (p === 'apple' ? signInWithApple() : signInWithGoogle());
    } catch (e) {
      if (!(e instanceof SignInCancelled)) Alert.alert(tr('Could not sign in'), tr((e as Error).message));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: 14, paddingHorizontal: 20 }}>
      <View style={{ gap: 4 }}>
        <Text variant="headline">{tr('Your account')}</Text>
        <Text variant="caption" tone="tertiary">
          {tr('Sign in to keep saved deals, your watchlist and savings on every phone you use.')}
        </Text>
      </View>

      {providers === null ? (
        <ActivityIndicator color={t.textTertiary} style={{ alignSelf: 'flex-start' }} />
      ) : providers.length === 0 ? (
        <Card style={{ padding: 16 }}>
          <Text variant="caption" tone="secondary">
            {tr(Platform.OS === 'web'
              ? 'Sign-in is available in the iOS and Android apps.'
              : 'Sign-in isn’t set up on this server yet. Everything stays on this phone for now.')}
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {providers.includes('apple') ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={
                t.scheme === 'dark'
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
              }
              cornerRadius={radius.pill}
              style={{ height: 50, opacity: busy ? 0.5 : 1 }}
              onPress={() => !busy && void run('apple')}
            />
          ) : null}
          {providers.includes('google') ? (
            <ProviderButton label={tr('Continue with Google')} busy={busy === 'google'} disabled={!!busy} onPress={() => void run('google')} />
          ) : null}
          {providers.includes('email') ? <EmailSignIn disabled={!!busy} /> : null}
        </View>
      )}
    </View>
  );
}

function ProviderButton({ label, onPress, busy, disabled }: { label: string; onPress: () => void; busy: boolean; disabled: boolean }) {
  const t = useTheme();
  return (
    <Tap onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}>
      <View
        style={{
          height: 50,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: t.hairline,
          backgroundColor: t.fill,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled && !busy ? 0.5 : 1,
        }}>
        {busy ? <ActivityIndicator color={t.text} /> : <Text variant="headline">{label}</Text>}
      </View>
    </Tap>
  );
}

/** A six-digit code by email: no password to choose or forget. */
function EmailSignIn({ disabled }: { disabled: boolean }) {
  const t = useTheme();
  const [step, setStep] = useState<'closed' | 'email' | 'code'>('closed');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = step === 'email' ? /^\S+@\S+\.\S+$/.test(email.trim()) : code.trim().length >= 6;

  const next = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      if (step === 'email') {
        await sendEmailCode(email);
        setStep('code');
      } else {
        await verifyEmailCode(email, code);
      }
    } catch (e) {
      Alert.alert(tr('Could not sign in'), tr((e as Error).message));
    } finally {
      setBusy(false);
    }
  };

  if (step === 'closed') return <ProviderButton label={tr('Continue with email')} busy={false} disabled={disabled} onPress={() => setStep('email')} />;

  return (
    <View style={{ gap: 10 }}>
      {step === 'code' ? <Text variant="caption" tone="secondary">{tr('We sent a code to {email}', { email: email.trim() })}</Text> : null}
      <View style={{ paddingHorizontal: 16, height: 50, justifyContent: 'center', borderRadius: radius.md, backgroundColor: t.fill }}>
        <TextInput
          key={step}
          autoFocus
          value={step === 'email' ? email : code}
          onChangeText={step === 'email' ? setEmail : setCode}
          placeholder={tr(step === 'email' ? 'Your email address' : 'Code from the email')}
          placeholderTextColor={t.textTertiary}
          keyboardType={step === 'email' ? 'email-address' : 'number-pad'}
          textContentType={step === 'email' ? 'emailAddress' : 'oneTimeCode'}
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={() => void next()}
          style={{ color: t.text, fontSize: 17 }}
        />
      </View>
      <Button block label={tr(step === 'email' ? 'Email me a code' : 'Sign in')} disabled={!ready || busy} onPress={() => void next()} />
    </View>
  );
}

function SignedIn() {
  const t = useTheme();
  const account = useApp((s) => s.account)!;
  const lastSyncedAt = useApp((s) => s.lastSyncedAt);
  const pending = useApp((s) => s.dirty.length > 0);
  const title = account.name || account.email || tr('Signed in');
  const initial = (account.name || account.email || '?').trim().charAt(0).toUpperCase();
  const via = account.providers.map((p) => tr(PROVIDER_LABEL[p])).join(` ${tr('and')} `);

  const confirmSignOut = () =>
    Alert.alert(tr('Sign out?'), tr('Your deals stay on this phone. Sign in again to sync them.'), [
      { text: tr('Cancel'), style: 'cancel' },
      { text: tr('Sign out'), onPress: () => void signOut() },
    ]);

  const confirmDelete = () =>
    Alert.alert(
      tr('Delete your account?'),
      [
        tr('This removes your account and everything synced with it from Pinch. Deals on this phone stay until you remove them.'),
        ...(useApp.getState().plan?.pro ? [tr('Your subscription is not cancelled by this. Cancel it in your store account settings.')] : []),
      ].join('\n\n'),
      [
        { text: tr('Cancel'), style: 'cancel' },
        {
          text: tr('Delete account'),
          style: 'destructive',
          onPress: () => void deleteAccount().catch((e: Error) => Alert.alert(tr('Could not delete'), e.message)),
        },
      ],
    );

  return (
    <View style={{ gap: 10, paddingHorizontal: 20 }}>
      <Text variant="headline">{tr('Your account')}</Text>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="headline" tone="inverse">{initial}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline" numberOfLines={1}>{title}</Text>
            <Text variant="caption" tone="tertiary" numberOfLines={1}>
              {pending ? tr('Syncing…') : lastSyncedAt ? tr('Synced {time}', { time: timeAgo(lastSyncedAt) }) : tr('Signed in with {via}', { via })}
            </Text>
          </View>
          <Icon ios="checkmark.icloud" android="cloud_done" size={20} color={t.textTertiary} />
        </View>
        <Row label={tr('Sign out')} onPress={confirmSignOut} />
        <Row label={tr('Delete account')} onPress={confirmDelete} subtle />
      </Card>
    </View>
  );
}

function Row({ label, onPress, subtle }: { label: string; onPress: () => void; subtle?: boolean }) {
  const t = useTheme();
  return (
    <Tap onPress={onPress} accessibilityRole="button">
      <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 0.5, borderTopColor: t.hairline }}>
        <Text variant="body" tone={subtle ? 'tertiary' : 'primary'}>{label}</Text>
      </View>
    </Tap>
  );
}
