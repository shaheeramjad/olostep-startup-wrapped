import Link from 'next/link';
import { ui } from '@/components/ui/styles';

export default function NotFound() {
  return (
    <div className={`${ui.container} max-w-[560px]! py-24 text-center`}>
      <h1 className="font-serif text-[40px] leading-none font-normal text-heading">
        We couldn’t find that Wrapped
      </h1>
      <p className="mt-3 text-text">
        Links last 90 days. This one may have expired, or the address has a typo.
      </p>
      <Link href="/" className={`${ui.buttonPrimary} mt-8`}>
        Make a Wrapped
      </Link>
    </div>
  );
}
