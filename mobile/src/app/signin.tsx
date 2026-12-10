import React, { useState } from "react";
import { Image, Text, View } from "react-native";
import { router } from "expo-router";
import { Banner, Button, Field, Screen, styles } from "../components/ui";
import {
  ApiError,
  DEFAULT_SERVER_URL,
  OfflineError,
  ProBooksApi,
} from "../lib/api";
import { useApp } from "../lib/AppState";
import { normalizeServerUrl } from "../lib/session";

export default function SignInScreen() {
  const { signIn, session } = useApp();
  const [serverUrl, setServerUrl] = useState(
    session?.serverUrl || DEFAULT_SERVER_URL,
  );
  const [email, setEmail] = useState(session?.email || "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (!email.trim() || (!challenge && !password)) {
      return setError("Enter your email and password.");
    }
    setBusy(true);
    const url = normalizeServerUrl(serverUrl);
    const api = new ProBooksApi(url);
    try {
      const result = challenge
        ? await api.signinTwoFactor(challenge, code.trim())
        : await api.signin(email.trim(), password);
      if (result.twoFactorSetupRequired) {
        setError(
          "Finish setting up two-step sign-in on the ProBooks website first.",
        );
        return;
      }
      if (result.twoFactorRequired && result.challengeToken) {
        setChallenge(result.challengeToken);
        return;
      }
      if (!result.accessToken) {
        setError("ProBooks did not sign you in. Try again.");
        return;
      }
      await signIn({
        serverUrl: url,
        email: email.trim(),
        token: result.accessToken,
        organizationId: result.organizationId,
        signedInAt: new Date().toISOString(),
      });
      router.back();
    } catch (err) {
      if (err instanceof OfflineError) {
        setError(
          "Can't reach ProBooks. Check the connection, or sign in later: everything stays saved on the phone.",
        );
      } else if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 400)
      ) {
        setError(
          challenge ? "That code did not work." : "Wrong email or password.",
        );
      } else {
        setError(err instanceof Error ? err.message : "Sign in failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={["bottom"]}>
      <View style={{ alignItems: "center", marginVertical: 20 }}>
        <Image
          source={require("../../assets/probooks-mark.png")}
          style={{ width: 72, height: 72 }}
          resizeMode="contain"
        />
        <Text style={[styles.title, { fontSize: 26, marginTop: 12 }]}>
          ProBooks mobile
        </Text>
        <Text style={[styles.hint, { textAlign: "center" }]}>
          Sign in with your ProBooks login. You only need to do this about once
          a month.
        </Text>
      </View>
      {error ? <Banner tone="danger" text={error} /> : null}
      {challenge ? (
        <Field
          label="Code from your authenticator app"
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          autoFocus
          textContentType="oneTimeCode"
        />
      ) : (
        <>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
          />
          <Field
            label="ProBooks address"
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        </>
      )}
      <Button
        title={challenge ? "Verify" : "Sign in"}
        onPress={submit}
        loading={busy}
      />
    </Screen>
  );
}
