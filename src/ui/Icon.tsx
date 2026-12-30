const paths = {
  play: 'M6 4l14 8-14 8z', pause: 'M7 4v16M17 4v16', stop: 'M5 5h14v14H5z', tick: 'M4 13l5 5L20 6', cross: 'M5 5l14 14M19 5L5 19',
  again: 'M20 12a8 8 0 1 1-3-6.2M20 3v5h-5', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', path: 'M2 14c3-7 7-7 10 0s7 7 10 0', clicks: 'M3 4h12v9H3zM17 9h5v11h-5zM3 17h10', eye: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0zM12 10v4', slide: 'M9 6L3 12l6 6M15 6l6 6-6 6',
  plus: 'M12 4v16M4 12h16', menu: 'M3 6h18M3 12h18M3 18h18', down: 'M12 4v15M5 12l7 7 7-7', up: 'M12 20V5M5 12l7-7 7 7',
  calm: 'M4 12h16', unsure: 'M2 14c3-7 7-7 10 0s7 7 10 0', stuck: 'M5 5l14 14M19 5L5 19',
};
export const Icon = ({ name, size = 20 }: { name: keyof typeof paths; size?: number }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} fill={name === 'play' || name === 'stop' ? 'currentColor' : 'none'} /></svg>
);
