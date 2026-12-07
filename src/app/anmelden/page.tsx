import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth/forms";
import { Panel } from "@/components/auth/panel";
import { currentSession } from "@/modules/authentication/access";
import { allowsAccess } from "@/modules/authentication/policy";
import { NoticeBox } from "@/components/stammdaten/views";

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [params, session] = await Promise.all([searchParams, currentSession()]);
  if (allowsAccess(session)) redirect("/");
  if (session && !session.user.twoFactorEnabled) redirect("/sicherheit/einrichten");

  return <Panel title="Anmelden" description="Melde dich am privaten Arbeitsbereich an.">
    {params.passwort === "1" && <NoticeBox>Passwort gespeichert. Melde dich erneut an.</NoticeBox>}
    {params.erneut === "1" && <NoticeBox>Melde dich mit deinem zweiten Faktor erneut an.</NoticeBox>}
    <SignInForm retry={Boolean(session)} />
  </Panel>;
}
