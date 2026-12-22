import { SettingsList } from "./SettingsList";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SettingsList />
      {children}
    </>
  );
}
