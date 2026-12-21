import { useId } from "react";

export function FluxMark() {
  const id = useId();
  const tile = id + "-tile";
  const ink = id + "-ink";
  const fold = id + "-fold";

  return (
    <svg viewBox="0 0 40 40" width="38" height="38" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={tile} x1="3" y1="2" x2="37" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B9CAFF" />
          <stop offset=".47" stopColor="#FAFCFF" />
          <stop offset="1" stopColor="#BDEEDD" />
        </linearGradient>
        <linearGradient id={ink} x1="12" y1="31" x2="32" y2="8" gradientUnits="userSpaceOnUse">
          <stop stopColor="#12315E" />
          <stop offset=".48" stopColor="#305DD5" />
          <stop offset="1" stopColor="#99C4FF" />
        </linearGradient>
        <linearGradient id={fold} x1="12" y1="31" x2="30" y2="15" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2452CB" />
          <stop offset="1" stopColor="#73B2FF" />
        </linearGradient>
      </defs>
      <rect x=".5" y=".5" width="39" height="39" rx="11.5" fill={"url(#" + tile + ")"} stroke="#F7F9FC" />
      <path d="M7 30c.3-13 5.2-22 16.2-22H35c-1.7 4.3-6.2 6.2-12.3 6.2-7 0-12 4.9-15.7 15.8Z" fill={"url(#" + ink + ")"} />
      <path d="M8 32c.2-8.7 5.4-14.9 14.5-14.9H31c-1.4 3.9-4.9 5.7-9.8 5.8-6.4.1-10.2 3.5-13.2 9.1Z" fill={"url(#" + fold + ")"} />
      <path d="M8 23c3.4-10 10-12.9 16.6-12.9h5.8" stroke="white" strokeOpacity=".68" strokeLinecap="round" />
    </svg>
  );
}
