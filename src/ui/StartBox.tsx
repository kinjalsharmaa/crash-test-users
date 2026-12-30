'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export const linkKey = 'crash-test-users-link'; // passes the link to the next page without putting it in the address bar
export const againKey = 'crash-test-users-again'; // the same, for "Test again": link, task and testers
export function StartBox() {
  const router = useRouter();
  const [link, setLink] = useState('');
  const go = (e: FormEvent) => { e.preventDefault(); if (link.trim()) sessionStorage.setItem(linkKey, link.trim()); router.push('/new'); };
  return (
    <form onSubmit={go}>
      <label htmlFor="url" className="sr-only">Your website link</label>
      <input id="url" className="in !h-[66px]" inputMode="url" autoComplete="url" placeholder="yourwebsite.com" value={link} onChange={(e) => setLink(e.target.value)} />
      <button className="btn p mt-2.5 !min-h-[66px] w-full !text-[25px]">Start a test</button>
    </form>
  );
}
