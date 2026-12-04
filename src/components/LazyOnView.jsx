import { useEffect, useRef, useState } from 'react';

// Mounts its children only once its own box comes within `margin` of the
// viewport — so below-the-fold code and its animation loops start late.
export default function LazyOnView({ children, className, margin = '600px 0px' }) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (near || !ref.current) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setNear(true);
        io.disconnect();
      }
    }, { rootMargin: margin });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near, margin]);

  return <div ref={ref} className={className}>{near ? children : null}</div>;
}
