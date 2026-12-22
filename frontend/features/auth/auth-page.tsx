"use client";

import { useState, type FormEvent } from "react";
import { Alert, Button, Group, Paper, PasswordInput, Radio, Stack, Text, TextInput, ThemeIcon, Title } from "@mantine/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, Hand, MessageCircle } from "lucide-react";
import { AuthError, homeByRole, login, register } from "@/services/auth";

type AuthPageProps = {
  mode: "login" | "register";
};

export function AuthPage({ mode }: AuthPageProps) {
  const isLogin = mode === "login";
  const router = useRouter();
  const [formMessage, setFormMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [role, setRole] = useState("sign"); // Radio.Card is a button, so FormData never contains the role
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clearError = (name: string) => setErrors((current) => (current[name] ? { ...current, [name]: "" } : current));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSending) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const field = (name: string) => String(formData.get(name) ?? "");
    if (!isLogin && field("password") !== field("confirmPassword")) {
      setErrors({ confirmPassword: "Kata sandi tidak sama." });
      setFormMessage("");
      return;
    }
    setFormMessage("");
    setErrors({});
    setIsSending(true);
    try {
      const credentials = { email: field("email"), password: field("password") };
      const user = isLogin
        ? await login(credentials)
        : await register({ ...credentials, name: field("name"), role });
      form.reset(); // Next.js keeps hidden pages alive, so do not leave the password behind.
      setRole("sign");
      router.push(homeByRole[user.role]);
    } catch (error) {
      if (error instanceof AuthError && Object.keys(error.fieldErrors).length) setErrors(error.fieldErrors);
      else setFormMessage(error instanceof Error ? error.message : "Permintaan gagal. Coba lagi.");
    } finally {
      setIsSending(false);
    }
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
          <Paper className="auth-conversation" component="section" aria-label="Contoh percakapan dua arah" p="md" radius="lg" withBorder>
            <Stack gap="sm">
              <Group className="auth-conversation-heading" gap="xs">
                <MessageCircle size={16} aria-hidden="true" />
                <Text size="sm" fw={700}>Contoh percakapan</Text>
              </Group>
              <Paper className="conversation-turn from-sign" p="sm" radius="md">
                <Group gap="sm" wrap="nowrap" align="flex-start">
                  <ThemeIcon color="white" variant="light" radius="xl" size="sm" aria-hidden="true"><Hand size={14} /></ThemeIcon>
                  <Stack gap={2}>
                    <Text component="span" size="xs" fw={700}>Dari isyarat</Text>
                    <Text size="sm">Halo, nama saya Adrian.</Text>
                  </Stack>
                </Group>
              </Paper>
              <Group className="auth-turn-connector" gap="xs" aria-hidden="true">
                <ArrowDown size={14} />
                <Text size="xs">Balasan</Text>
              </Group>
              <Paper className="conversation-turn from-voice" p="sm" radius="md">
                <Group gap="sm" wrap="nowrap" align="flex-start">
                  <ThemeIcon color="white" variant="light" radius="xl" size="sm" aria-hidden="true"><MessageCircle size={14} /></ThemeIcon>
                  <Stack gap={2}>
                    <Text component="span" size="xs" fw={700}>Dari suara</Text>
                    <Text size="sm">Senang bertemu dengan Anda.</Text>
                  </Stack>
                </Group>
              </Paper>
            </Stack>
          </Paper>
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

          <form className="auth-form" method="post" onSubmit={handleSubmit}>
            {!isLogin && (
              <>
                <div className="auth-field">
                  <TextInput label="Nama lengkap" id="full-name" name="name" error={errors.name} onChange={() => clearError("name")} autoComplete="name" placeholder="Nama sesuai identitas" required withAsterisk={false} size="md" />
                </div>
              </>
            )}
            <div className="auth-field">
              <TextInput label="Email" id="email" name="email" error={errors.email} onChange={() => clearError("email")} type="email" autoComplete="email" placeholder="nama@email.com" required withAsterisk={false} size="md" />
            </div>
            <div className="auth-field">
              <PasswordInput label="Kata sandi" id="password" name="password" error={errors.password} onChange={() => clearError("password")} autoComplete={isLogin ? "current-password" : "new-password"} placeholder="Masukkan kata sandi" minLength={8} required withAsterisk={false} size="md" />
              <Text className="password-hint" size="sm">Minimal 8 karakter.</Text>
            </div>
            {!isLogin && (
              <>
                <div className="auth-field">
                  <PasswordInput label="Ulangi kata sandi" id="confirm-password" name="confirmPassword" error={errors.confirmPassword} onChange={() => clearError("confirmPassword")} autoComplete="new-password" placeholder="Ulangi kata sandi" minLength={8} required withAsterisk={false} size="md" />
                </div>
                <Radio.Group name="role" label="Saya mendaftar sebagai" error={errors.role} value={role} onChange={(value) => { setRole(value); clearError("role"); }} size="md">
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

            <Button
              type="submit"
              loading={isSending}
              loaderProps={{ color: "white", size: "sm" }}
              aria-busy={isSending}
              fullWidth
              size="md"
              className="auth-submit"
            >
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