import type { Playback, Command } from "../../../packages/protocol/domain";
import type { Locale, Key } from "./i18n";
import { readingSeconds } from "../../../packages/protocol/text-tools";

export const desktop = import.meta.env.VITE_DESKTOP === "1";
type Copy = [en: string, uk: string, ru: string];
const labels = {
  helpEditor: [
    "⌘N creates a script. ⌘O imports TXT, DOCX or a Teleo JSON backup. Changes are saved on this Mac. Press Command and comma for settings.",
    "⌘N створює сценарій. ⌘O імпортує TXT, DOCX або резервну копію Teleo у форматі JSON. Зміни зберігаються на Mac. Налаштування відкриває ⌘ + кома.",
    "⌘N создаёт сценарий. ⌘O импортирует TXT, DOCX или резервную копию Teleo в формате JSON. Изменения сохраняются на Mac. Настройки открываются по ⌘ + запятая.",
  ],
  helpExit: [
    "Use Editor to correct the text and keep the remote connected.",
    "Кнопка «До редактора» дає змогу виправити текст і зберегти з’єднання з пультом.",
    "Кнопка «В редактор» позволяет исправить текст и сохранить подключение пульта.",
  ],
  helpRemote: [
    "To end the session, open Remote and choose Disconnect remote.",
    "Щоб завершити сеанс, відкрийте «Пульт» і виберіть «Від’єднати пульт».",
    "Чтобы завершить сеанс, откройте «Пульт» и выберите «Отключить пульт».",
  ],
  pairedMic: ["Paired remote", "Під’єднаний пульт", "Подключённый пульт"],
  collapse: [
    "Exit full screen",
    "Вийти з повного екрана",
    "Выйти из полного экрана",
  ],
  voiceMenu: [
    "Recognition settings",
    "Налаштування розпізнавання",
    "Настройки распознавания",
  ],
  voiceShort: ["Recognition", "Розпізнавання", "Распознавание"],
  browserHint: [
    "Your browser provides speech recognition.",
    "Розпізнаванням керує браузер.",
    "Распознавание выполняет браузер.",
  ],
  noLocal: [
    "No speech recognition here. Connect a phone via Remote or use manual scroll.",
    "Браузер не розпізнає мовлення. Під’єднайте телефон через пульт або запустіть прокрутку.",
    "Браузер не поддерживает распознавание. Подключите телефон через пульт или включите прокрутку.",
  ],
  ruOnly: [
    "Vosk works only in Russian. For other languages select Apple Speech.",
    "Vosk працює лише з російською. Для інших мов виберіть Apple Speech.",
    "Vosk работает только с русским языком. Для других языков выберите Apple Speech.",
  ],
  appleHint: [
    "Apple Speech may use the network.",
    "Apple Speech може використовувати мережу.",
    "Для Apple Speech может понадобиться интернет.",
  ],
  offline: [
    "Vosk works offline on this Mac.",
    "Vosk працює на Mac без інтернету.",
    "Vosk работает на Mac без интернета.",
  ],
  pairFirst: [
    "Connect a phone via Remote to use its microphone.",
    "Щоб використати мікрофон телефона, під’єднайте його як пульт.",
    "Чтобы использовать микрофон телефона, подключите его как пульт.",
  ],
  empty: [
    "Paste your script or import a file to start.",
    "Вставте текст або імпортуйте файл.",
    "Вставьте текст или импортируйте файл.",
  ],
  remote: ["Remote", "Пульт", "Пульт"],
  recognition: ["Technology", "Технологія", "Технология"],
  cancelInvite: [
    "Cancel invitation",
    "Скасувати запрошення",
    "Отменить приглашение",
  ],
  settings: ["Settings", "Налаштування", "Настройки"],
  textTools: ["Tools", "Інструменти", "Инструменты"],
  voiceLocal: ["Mac", "Mac", "Mac"],
  voiceVoskLanguage: [
    "Offline mode supports Russian. Choose Apple in Voice settings for this script.",
    "Офлайн доступна російська. Для цього тексту виберіть Apple у налаштуваннях голосу.",
    "Офлайн доступен русский язык. Для этого текста выберите Apple в настройках голоса.",
  ],
  voiceVoskEngine: [
    "Offline · Russian (Vosk)",
    "Офлайн · російська (Vosk)",
    "Офлайн · русский (Vosk)",
  ],
  voiceAppleEngine: ["Apple", "Apple", "Apple"],
  revoke: ["Disconnect remote", "Від’єднати пульт", "Отключить пульт"],
  allow: ["Connect", "Підключити", "Подключить"],
  tourEditorBody: [
    "Paste or type a script. Changes are saved on this Mac. Switch scripts in the library.",
    "Вставте або напишіть сценарій. Зміни зберігаються на Mac. Вибирайте сценарії в бібліотеці.",
    "Вставьте или напишите сценарий. Изменения сохраняются на Mac. Выбирайте сценарии в библиотеке.",
  ],
  tourToolsBody: [
    "Clean up pasted text, split sentences and add cues in brackets. Use ⌘Z to undo.",
    "Очистьте текст, розділіть його на речення та додайте ремарки. ⌘Z скасовує зміни.",
    "Очистите текст, разбейте на предложения и добавьте ремарки. ⌘Z отменяет изменения.",
  ],
  tourReadBody: [
    "Click Read. Space starts and pauses scrolling. Adjust speed with ↑ and ↓.",
    "Натисніть «Читати». Пробіл запускає і зупиняє прокрутку. Змінюйте швидкість клавішами ↑ і ↓.",
    "Нажмите «Читать». Пробел запускает и останавливает прокрутку. Меняйте скорость клавишами ↑ и ↓.",
  ],
  tourPhoneBody: [
    "Scan the QR code and confirm on your Mac. You can switch off the script preview before connecting.",
    "Відскануйте QR-код і підтвердьте на Mac. Перегляд тексту можна вимкнути до підключення.",
    "Отсканируйте QR-код и подтвердите на Mac. Просмотр текста можно выключить до подключения.",
  ],
  pairHelper: [
    "Scan with your phone, then confirm on this Mac.",
    "Відскануйте код телефоном і підтвердьте на Mac.",
    "Сканируйте код телефоном и подтвердите подключение на Mac.",
  ],
} satisfies Record<string, Copy>;
export function macLabel(locale: Locale, key: keyof typeof labels) {
  return labels[key][locale === "ru" ? 2 : locale === "uk" ? 1 : 0];
}
export function macOverride(locale: Locale, key: Key) {
  return desktop && Object.hasOwn(labels, key)
    ? macLabel(locale, key as keyof typeof labels)
    : undefined;
}
export function scriptMeta(locale: Locale, count: number, speed: number) {
  const cat = new Intl.PluralRules(locale).select(count);
  const units =
    locale === "ru"
      ? ["слово", "слова", "слов"]
      : locale === "uk"
        ? ["слово", "слова", "слів"]
        : ["word", "words", "words"];
  const words =
    count.toLocaleString(locale) +
    " " +
    units[cat === "one" ? 0 : cat === "few" ? 1 : 2];
  const seconds = Math.max(1, readingSeconds(count, speed));
  const time =
    seconds < 60
      ? seconds + (locale === "en" ? " s" : " с")
      : Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  return count ? words + " · ≈ " + time : words;
}
export function readable(body?: string) {
  return Boolean(body?.trim());
}
// Called before the normal command and countdown handling.
export function prepareTake(engine: Playback, action: Command["action"]) {
  if (action === "pause" || (action === "togglePlay" && engine.playing))
    engine.countdown = 0;
  if (
    (action !== "play" && action !== "togglePlay") ||
    engine.playing ||
    engine.maximum <= 0 ||
    engine.position < engine.maximum - 1
  )
    return false;
  engine.command({ action: "restart" });
  return true;
}
