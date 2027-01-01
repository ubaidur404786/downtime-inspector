/** Small drawings. They are decoration: the words beside them say the same. */
const icon = (d: string, size = 20) => () => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
export const Download = icon("M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14");
export const Upload = icon("M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M5 20h14", 26);
export const Plus = icon("M12 5v14M5 12h14");
export const Menu = icon("M4 7h16M4 12h16M4 17h16", 24);
export const Share = icon("M12 15V4m0 0L8 8m4-4 4 4M6 12v7h12v-7");
/** The assistant: the pen line of the recorder with a spark. */
export const Assistant = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2 15h3.5l2-6 3.5 11 2.5-7 1.2 2H18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M18.5 1.5c.5 3 1.5 4 4 4.5-2.5.5-3.5 1.5-4 4.5-.5-3-1.5-4-4-4.5 2.5-.5 3.5-1.5 4-4.5z" fill="currentColor" />
  </svg>);
export const Logo = () => <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#e3f0e8" /><rect x="13" y="2" width="9" height="28" fill="#ffe14a" /><path d="M2 19h9l3 3 4-16 4 18 2-5h6" fill="none" stroke="#1d57c4" strokeWidth="3" strokeLinejoin="round" /></svg>;
