<script context="module">
  export const P = {
    print: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z', orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', drop: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', chat: 'M4 5h16v11h-9l-5 4v-4H4z',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', x: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', back: 'm9 5 7 7-7 7', out: 'M17 17 7 7M7 15V7h8', check: 'm5 12 5 5 9-10', clock: 'M12 7v5l3 3', dot: 'M12 12h.01',
    link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', unlink: 'M16 14l3-3a4 4 0 0 0-6-6M8 10l-3 3a4 4 0 0 0 6 6M4 4l16 16', pen: 'M4 20l1-5L16 4l4 4L9 19z', up: 'M12 19V5M6 11l6-6 6 6',
    scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9v6M12 9v6M16 9v6', cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.5 8 20 19M8.5 16 20 5', bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', warn: 'M12 4 2.5 20h19zM12 10v4M12 17h.01',
  };
</script>
<script>
  export let n; export let size = 24; export let w = 2.4;
</script>
<svg style="width:{size / 16}rem;height:{size / 16}rem;flex:none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={w} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n] || n} /></svg>
