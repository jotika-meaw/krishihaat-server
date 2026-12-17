export const ROLES = ['user', 'operator', 'admin'] as const;
export const CROP_CATEGORIES = ['Fruit', 'Vegetable', 'Rice & Grain', 'Fish', 'Honey & Dairy', 'Spice'] as const;
export const BATCH_STATUS = ['open', 'dispatched', 'delivered', 'cancelled'] as const;
export const ORDER_STATUS = ['pending', 'confirmed', 'dispatched', 'delivered', 'failed', 'cancelled'] as const;
export const PAYMENT_STATUS = ['unpaid', 'paid', 'refund_pending'] as const;
export const TRANSACTION_STATUS = ['VALID', 'FAILED', 'CANCELLED'] as const;
export const PAYMENT_GATEWAYS = ['sslcommerz', 'stripe'] as const;

export type Role = (typeof ROLES)[number];
export type CropCategory = (typeof CROP_CATEGORIES)[number];
export type BatchStatus = (typeof BATCH_STATUS)[number];
export type OrderStatus = (typeof ORDER_STATUS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];
export type TransactionStatus = (typeof TRANSACTION_STATUS)[number];
export type PaymentGateway = (typeof PAYMENT_GATEWAYS)[number];

/** The 64 districts of Bangladesh, by division. */
export const BD_DISTRICTS = [
  // Dhaka
  'Dhaka', 'Faridpur', 'Gazipur', 'Gopalganj', 'Kishoreganj', 'Madaripur', 'Manikganj', 'Munshiganj', 'Narayanganj', 'Narsingdi', 'Rajbari', 'Shariatpur', 'Tangail',
  // Chattogram
  'Bandarban', 'Brahmanbaria', 'Chandpur', 'Chattogram', 'Cumilla', "Cox's Bazar", 'Feni', 'Khagrachhari', 'Lakshmipur', 'Noakhali', 'Rangamati',
  // Rajshahi
  'Bogura', 'Chapai Nawabganj', 'Joypurhat', 'Naogaon', 'Natore', 'Pabna', 'Rajshahi', 'Sirajganj',
  // Khulna
  'Bagerhat', 'Chuadanga', 'Jashore', 'Jhenaidah', 'Khulna', 'Kushtia', 'Magura', 'Meherpur', 'Narail', 'Satkhira',
  // Barishal
  'Barguna', 'Barishal', 'Bhola', 'Jhalokathi', 'Patuakhali', 'Pirojpur',
  // Sylhet
  'Habiganj', 'Moulvibazar', 'Sunamganj', 'Sylhet',
  // Rangpur
  'Dinajpur', 'Gaibandha', 'Kurigram', 'Lalmonirhat', 'Nilphamari', 'Panchagarh', 'Rangpur', 'Thakurgaon',
  // Mymensingh
  'Jamalpur', 'Mymensingh', 'Netrokona', 'Sherpur',
] as const;
