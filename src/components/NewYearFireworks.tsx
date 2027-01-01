import { useEffect, useRef } from 'react';

const colors = ['#ffc254', '#70dcff', '#ff87bb', '#ba9aff', '#ffda89'];
// Relative centers and sizes keep the middle clear for the title and controls.
const landscape = [[.15, .32, 1], [.85, .37, .93], [.75, .15, .52], [.225, .55, .54], [.94, .6, .45]];
const portrait = [[.17, .14, 1], [.86, .20, .85], [.83, .07, .45], [.09, .72, .55], [.94, .76, .68]];

// Fixed directions and speeds keep each trail continuous across frames and resizes.
const sparks = Array.from({ length: 110 }, (_, i) => {
  const angle = i * 2.4;
  const speed = Math.sqrt((i * 73 % 101) / 101) * .8 + .22;
  return { dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, size: .6 + i % 5 * .23 };
});

function rocket(ctx: CanvasRenderingContext2D, distance: number, progress: number, color: string) {
  const y = distance * (1 - progress) ** 2;
  const h = Math.min(distance - y, 100);
  const tail = ctx.createLinearGradient(0, y, 0, y + h);
  tail.addColorStop(0, '#fff9da');
  tail.addColorStop(.12, color);
  tail.addColorStop(1, color + '00');
  ctx.fillStyle = tail;
  ctx.fillRect(-1, y, 2, h);
  ctx.fillRect(-2, y, 4, 4);
}

function burst(ctx: CanvasRenderingContext2D, radius: number, color: string, progress: number) {
  // Ease out into the same still frame shown when motion is disabled.
  const reach = 1 - (1 - progress) ** 3;
  const gravity = progress ** 2 * (3 - 2 * progress);
  ctx.scale(radius / 160, radius / 160);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 150);
  glow.addColorStop(0, '#fffbe6');
  glow.addColorStop(.05, color + 'af');
  glow.addColorStop(.35, color + '4d');
  glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(-150, -150, 300, 300);
  ctx.lineCap = 'round';
  for (const [i, { dx, dy, size }] of sparks.entries()) {
    const x = dx * reach * 140;
    const y = dy * reach * 140;
    const fall = gravity * (13 + i % 7 * 2);
    ctx.strokeStyle = i % 4 === 0 ? '#fff6de' : color;
    ctx.globalAlpha = size * .32;
    ctx.lineWidth = size;
    const start = progress * (.28 + (i % 6) * .07);
    ctx.beginPath();
    ctx.moveTo(x * start, y * start + fall * start ** 2);
    ctx.quadraticCurveTo(x * (1 + start) / 2, y * (1 + start) / 2 + fall * start, x, y + fall);
    ctx.stroke();
    ctx.fillStyle = i % 3 ? '#fff8dd' : color;
    for (let j = 0; j < 6; j++) {
      const t = 1 - j * (.035 + (i % 7) * .009);
      ctx.globalAlpha = (1 - j * .15) * (.79 + .21 * Math.sin(i + j + progress * 12));
      ctx.fillRect(t * x, t * y + t * t * fall, size * 1.45, size * 1.45);
    }
    if (i % 11 === 0) {
      ctx.globalAlpha = .78;
      ctx.fillRect(x - 3, y + fall, 8, 1);
      ctx.fillRect(x, y + fall - 3, 1, 8);
    }
  }
}

export default function NewYearFireworks({ launch, motion }: { launch: number; motion: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frame = 0;
    const start = performance.now();
    const flight = launch ? 620 : 0;
    const bloom = 1050;
    const stagger = launch ? 210 : 100;

    const draw = (time: number) => {
      const { clientWidth: width, clientHeight: height } = canvas;
      const ratio = Math.min(devicePixelRatio, 2);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';
      const positions = width < height ? portrait : landscape;
      const size = Math.min(width * (width < height ? .22 : .154), height * .31);
      const elapsed = motion ? time - start : Infinity;
      positions.forEach(([x, y, scale], index) => {
        const age = elapsed - index * stagger;
        if (age < 0) return;
        const color = colors[(index + launch) % colors.length];
        ctx.save();
        ctx.translate(x * width, y * height);
        if (age < flight) rocket(ctx, (.88 - y) * height, age / flight, color);
        else burst(ctx, size * scale, color, Math.min(1, (age - flight) / bloom));
        ctx.restore();
      });
      if (elapsed < flight + bloom + (positions.length - 1) * stagger) frame = requestAnimationFrame(draw);
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      draw(performance.now());
    });
    observer.observe(canvas);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [launch, motion]);

  return <canvas ref={ref} className="new-year-fireworks" aria-hidden="true" />;
}
