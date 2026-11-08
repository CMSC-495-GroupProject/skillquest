import type { SVGProps } from "react";

/** Small stroke icons. Decorative by default; pass a title to make one meaningful. */
type IconProps = SVGProps<SVGSVGElement> & { size?: number; title?: string };

function make(paths: string[], fill = false) {
  return function Icon({ size = 16, title, ...rest }: IconProps) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"}
        stroke={fill ? "none" : "currentColor"} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
        aria-hidden={title ? undefined : true} role={title ? "img" : undefined} focusable="false" {...rest}>
        {title ? <title>{title}</title> : null}
        {paths.map((d) => <path key={d} d={d} />)}
      </svg>
    );
  };
}

export const IconCheck = make(["M5 12.5l4.5 4.5L19 7.5"]);
export const IconX = make(["M6 6l12 12", "M18 6L6 18"]);
export const IconChevronRight = make(["M9 6l6 6-6 6"]);
export const IconChevronDown = make(["M6 9l6 6 6-6"]);
export const IconChevronUp = make(["M6 15l6-6 6 6"]);
export const IconArrowRight = make(["M5 12h14", "M13 6l6 6-6 6"]);
export const IconArrowLeft = make(["M19 12H5", "M11 6l-6 6 6 6"]);
export const IconSearch = make(["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M20 20l-4-4"]);
export const IconHome = make(["M4 11l8-7 8 7", "M6 9.5V20h12V9.5"]);
export const IconMap = make(["M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4z", "M9 4v13.5", "M15 6.5V20"]);
export const IconCompass = make(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M15.5 8.5l-2 5-5 2 2-5 5-2z"]);
export const IconLayers = make(["M12 3l9 5-9 5-9-5 9-5z", "M3 13l9 5 9-5"]);
export const IconAward = make(["M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z", "M8.5 14l-1.5 7 5-3 5 3-1.5-7"]);
export const IconInbox = make(["M3 13l3-8h12l3 8", "M3 13v6h18v-6", "M3 13h5l1.5 2.5h5L16 13h5"]);
export const IconSettings = make(["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"]);
export const IconSun = make(["M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M12 2v2", "M12 20v2", "M4.9 4.9l1.4 1.4",
  "M17.7 17.7l1.4 1.4", "M2 12h2", "M20 12h2", "M4.9 19.1l1.4-1.4", "M17.7 6.3l1.4-1.4"]);
export const IconMoon = make(["M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"]);
export const IconMonitor = make(["M3 5h18v11H3z", "M8 20h8", "M12 16v4"]);
export const IconLogOut = make(["M15 4h4v16h-4", "M10 8l-4 4 4 4", "M6 12h11"]);
export const IconUpload = make(["M12 16V4", "M7 9l5-5 5 5", "M4 16v4h16v-4"]);
export const IconFile = make(["M14 3H6v18h12V7l-4-4z", "M14 3v4h4"]);
export const IconAlert = make(["M12 3l10 18H2L12 3z", "M12 10v4", "M12 17.5v.01"]);
export const IconInfo = make(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 11v5", "M12 7.5v.01"]);
export const IconClock = make(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7v5l3 2"]);
export const IconLock = make(["M6 11h12v10H6z", "M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11"]);
export const IconPlay = make(["M8 5l11 7-11 7V5z"]);
export const IconBook = make(["M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2V5z", "M4 19a2 2 0 0 1 2-2h14"]);
export const IconUser = make(["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"]);
export const IconRefresh = make(["M20 11a8 8 0 0 0-14.5-4.5L4 8", "M4 4v4h4", "M4 13a8 8 0 0 0 14.5 4.5L20 16",
  "M20 20v-4h-4"]);
export const IconEdit = make(["M4 20h4L19 9l-4-4L4 16v4z", "M14 6l4 4"]);
export const IconGrip = make(["M9 6h.01", "M15 6h.01", "M9 12h.01", "M15 12h.01", "M9 18h.01", "M15 18h.01"]);
export const IconChart = make(["M4 20V10", "M10 20V4", "M16 20v-7", "M22 20H2"]);
export const IconFlag = make(["M5 21V4", "M5 4h11l-2 4 2 4H5"]);
export const IconCode =make(["M8 7l-5 5 5 5", "M16 7l5 5-5 5", "M13.5 5l-3 14"]);
export const IconServer = make(["M4 4h16v6H4z", "M4 14h16v6H4z", "M8 7h.01", "M8 17h.01"]);
export const IconBriefcase = make(["M3 8h18v12H3z", "M8 8V5h8v3", "M3 13h18"]);
export const IconChat = make(["M4 5h16v11H9l-5 4V5z"]);
export const IconUsers = make(["M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M2.5 20a6.5 6.5 0 0 1 13 0", "M16 4.5a3.5 3.5 0 0 1 0 6.5", "M18 14a6 6 0 0 1 3.5 6"]);
export const IconThumbUp = make(["M7 11v9H4v-9h3z", "M7 11l4-7a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.3 20H7"]);
export const IconThumbDown = make(["M7 13V4H4v9h3z", "M7 13l4 7a2 2 0 0 0 2-2v-4h5.5a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 17.3 4H7"]);
