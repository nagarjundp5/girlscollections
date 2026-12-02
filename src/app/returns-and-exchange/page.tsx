import { Metadata } from 'next';
import PolicyLayout from '@/components/policies/PolicyLayout';
import { returnsAndExchange } from '@/content/policies/returnsAndExchange';

export const metadata: Metadata = {
  title: 'Returns & Exchange Policy | The Girls Collections',
  description: 'Exchange within 7 days of delivery, after a quality check. For returns, please contact us at thegirlscollections0@gmail.com or 74838 48505.',
  alternates: {
    canonical: 'https://thegirlscollections.com/returns-and-exchange',
  },
};

export default function ReturnsAndExchangePage() {
  return <PolicyLayout policy={returnsAndExchange} />;
}
