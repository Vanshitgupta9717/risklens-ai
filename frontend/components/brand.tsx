import Link from "next/link";
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="RiskLens AI">
      <span className="brand-mark">
        <svg
          width="26"
          height="26"
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M16 3 27 7v8c0 6.6-5 11.2-11 14-6-2.8-11-7.4-11-14V7L16 3Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle
            cx="14.6"
            cy="14.3"
            r="5.6"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="m18.8 18.4 4.2 4.1M12 15.7l2-2 1.4 1.2 2.5-2.7"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span>
        RiskLens <em>AI</em>
      </span>
    </Link>
  );
}
