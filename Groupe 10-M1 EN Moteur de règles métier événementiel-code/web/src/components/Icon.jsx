const paths = {
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  bolt: "M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z",
  sliders: "M4 7h6M14 7h6M4 17h10M18 17h2M10 4v6M14 14v6",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  bag: "M6 8h12l1 12H5L6 8ZM9 8V6a3 3 0 0 1 6 0v2",
  flask: "M9 3h6M10 3v6l-5.5 9A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-3L14 9V3M7.5 15h9",
  play: "M8 5.5v13l10-6.5-10-6.5Z",
  plus: "M12 5v14M5 12h14",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",
  x: "M6 6l12 12M18 6 6 18",
  check: "M20 6 9 17l-5-5",
  chevronRight: "m9 6 6 6-6 6",
  chevronDown: "m6 9 6 6 6-6",
  download: "M12 3v12M7 10l5 5 5-5M4 21h16",
  refresh: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6",
  pencil: "M4 20h4L20 8l-4-4L4 16v4ZM14 6l4 4",
  beaker: "M6 3h12M9 3v7l-4 8a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-4-8V3M7 15h10",
  wifi: "M2 8.5a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8.5 15.5a6 6 0 0 1 7 0M12 19h.01",
  alert: "M12 3 2 21h20L12 3ZM12 9v5M12 18h.01",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  filter: "M3 5h18l-7 8v6l-4 2v-8L3 5Z",
  arrowUpRight: "M7 17 17 7M8 7h9v9",
  copy: "M9 9h10v12H9zM5 15H3V3h12v2",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  sms: "M4 4h16v12H9l-5 4V4Z",
  monitor: "M3 4h18v12H3zM8 20h8M12 16v4",
  webhook: "M9 8a3 3 0 1 1 4 2.8M15 13a3 3 0 1 1-1.5 5.6M8.5 15a3 3 0 1 0 1 5.6M12 10.8 9 16M14 16h-4",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  zap: "M13 2 4 14h6l-1 8 9-12h-6l1-8Z",
  activity: "M3 12h4l3-8 4 16 3-8h4",
  database: "M12 3c5 0 9 1.3 9 3s-4 3-9 3-9-1.3-9-3 4-3 9-3ZM3 6v12c0 1.7 4 3 9 3s9-1.3 9-3V6M3 12c0 1.7 4 3 9 3s9-1.3 9-3",
  folder: "M3 6h6l2 3h10v11H3V6Z",
  terminal: "M4 4h16v16H4zM8 9l3 3-3 3M13 15h4",
  shield: "M12 3l8 3v6c0 4.5-3.4 7.7-8 9-4.6-1.3-8-4.5-8-9V6l8-3Z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 8h.01",
  layers: "M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  send: "M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z",
  power: "M12 3v9M6.6 6.6a8 8 0 1 0 10.8 0",
  wallet: "M3 7h18v12H3zM3 7l3-3h12l3 3M16 13h.01",
  bell: "M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M10 20a2 2 0 0 0 4 0",
};

export default function Icon({ name, size = 18, strokeWidth = 1.7, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {(paths[name] || paths.info).split("M").filter(Boolean).map((segment, index) => (
        <path key={index} d={`M${segment}`} />
      ))}
    </svg>
  );
}
