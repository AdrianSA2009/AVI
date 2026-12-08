"use client";

import { useState, type FormEvent } from "react";
import { Alert, Button, Paper, PasswordInput, Radio, Stack, Text, TextInput, Title } from "@mantine/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { homeByRole, login, register } from "@/services/auth";

type AuthPageProps = {
  mode: "login" | "register";
};

export function AuthPage({ mode }: AuthPageProps) {
  const isLogin = mode === "login";
  const router = useRouter();
  const [formMessage, setFormMessage] = useState("");
  const [isSending, setIsSending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const field = (name: string) => String(formData.get(name) ?? "");
    if (!isLogin && field("password") !== field("confirmPassword")) {
      setFormMessage("Kata sandi tidak sama.");
      return;
    }
    setFormMessage("");
    setIsSending(true);
    try {
      const credentials = { email: field("email"), password: field("password") };
      const user = isLogin
        ? await login(credentials)
        : await register({ ...credentials, name: field("name"), role: field("role") });
      form.reset(); // Next.js keeps hidden pages alive, so do not leave the password behind.
      router.push(homeByRole[user.role]);
    } catch (error) {
      setFormMessage(error instanceof Error ? error.message : "Permintaan gagal. Coba lagi.");
    }
    setIsSending(false);
  }

  return (
    <main className={`auth-layout${isLogin ? "" : " is-register"}`}>
      <aside className="auth-aside">
        <Link className="brand auth-brand" href="/login">
          <span className="brand-symbol" aria-hidden="true"><i /><i /></span>
          <Text component="span" className="auth-brand-name" size="sm" fw={700}>Translasi SIBI</Text>
        </Link>
        <Stack className="auth-aside-content" gap="md">
          <Title order={2} size="h1">{isLogin ? <>Isyarat jadi teks.<br />Suara jadi isyarat.</> : <>Daftar sekali.<br />Langsung bercakap.</>}</Title>
          <Text className="auth-tagline" size="md">
            {isLogin
              ? "Percakapan dua arah antara pengguna SIBI dan pengguna Bahasa Indonesia."
              : "Pilih peran sesuai cara Anda berkomunikasi. Akun admin dibuat oleh pengelola sistem."}
          </Text>
          <Stack className="auth-conversation" aria-label="Contoh percakapan dua arah" gap="md">
            <Paper className="conversation-turn from-sign" p="sm" radius="md">
              <Text component="span" size="xs">Dari isyarat</Text>
              <Text size="sm">Halo, nama saya Adrian.</Text>
            </Paper>
            <Paper className="conversation-turn from-voice" p="sm" radius="md">
              <Text component="span" size="xs">Dari suara</Text>
              <Text size="sm">Senang bertemu dengan Anda.</Text>
            </Paper>
          </Stack>
        </Stack>
      </aside>

      <section className="auth-main" aria-labelledby="auth-title">
        <div className="auth-form-wrap">
          <Title order={1} id="auth-title" size="h2">{isLogin ? "Masuk ke akun Anda" : "Buat akun Anda"}</Title>
          <Text className="auth-description" size="sm">
            {isLogin
              ? "Admin, pengguna isyarat, dan pengguna umum masuk dari sini."
              : "Isi data diri, lalu pilih peran Anda."}
          </Text>

          <form className="auth-form" onSubmit={handleSubmit}>
            {!isLogin && (
              <>
                <div className="auth-field">
                  <TextInput label="Nama lengkap" id="full-name" name="name" autoComplete="name" placeholder="Nama sesuai identitas" required withAsterisk={false} size="md" />
                </div>
              </>
            )}
            <div className="auth-field">
              <TextInput label="Email" id="email" name="email" type="email" autoComplete="email" placeholder="nama@email.com" required withAsterisk={false} size="md" />
            </div>
            <div className="auth-field">
              <PasswordInput label="Kata sandi" id="password" name="password" autoComplete={isLogin ? "current-password" : "new-password"} placeholder="Masukkan kata sandi" minLength={8} required withAsterisk={false} size="md" />
              <Text className="password-hint" size="sm">Minimal 8 karakter.</Text>
            </div>
            {!isLogin && (
              <>
                <div className="auth-field">
                  <PasswordInput label="Ulangi kata sandi" id="confirm-password" name="confirmPassword" autoComplete="new-password" placeholder="Ulangi kata sandi" minLength={8} required withAsterisk={false} size="md" />
                </div>
                <Radio.Group name="role" label="Saya mendaftar sebagai" defaultValue="sign" size="md">
                  <div className="auth-role-options">
                  <Radio.Card value="sign" className="auth-role-card" radius="md" p="md">
                    <Radio.Indicator />
                    <span className="auth-role-copy"><Text component="span" size="sm" fw={600}>Pengguna bahasa isyarat</Text><Text component="span" size="sm">Isyarat SIBI jadi teks dan suara</Text></span>
                  </Radio.Card>
                  <Radio.Card value="general" className="auth-role-card" radius="md" p="md">
                    <Radio.Indicator />
                    <span className="auth-role-copy"><Text component="span" size="sm" fw={600}>Pengguna umum</Text><Text component="span" size="sm">Suara atau teks jadi isyarat</Text></span>
                  </Radio.Card>
                  </div>
                </Radio.Group>
              </>
            )}

            <Button type="submit" loading={isSending} fullWidth size="md" className="auth-submit">
              {isLogin ? "Masuk" : "Buat akun"}
            </Button>
          </form>

          <Text className="auth-switch" size="sm">
            {isLogin ? "Belum punya akun?" : "Sudah punya akun?"}{" "}
            <Link href={isLogin ? "/register" : "/login"}>{isLogin ? "Daftar" : "Masuk"}</Link>
          </Text>
          {formMessage && <Alert color="red" role="status" aria-live="polite" mt="md">{formMessage}</Alert>}
        </div>
      </section>
    </main>
  );
}