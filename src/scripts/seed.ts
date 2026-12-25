/**
 * Seeds demo data so every flow can be checked: 10 crops, an admin, 2 verified
 * operators, 1 operator waiting for verification, 2 buyers, 15 batches (open,
 * sold out, dispatched, delivered, cancelled) and paid orders with payments.
 *
 * Run: npm run seed   (wipes the KrishiHaat collections first; refuses in production unless SEED_FORCE=true)
 * Images are served by the client from /images, so set CLIENT_URLS to the deployed client before seeding production.
 */
import { hashPassword } from 'better-auth/crypto';
import mongoose, { Types } from 'mongoose';
import { config } from '../app/config';
import { connectDB } from '../app/lib/db';
import { Batch } from '../app/modules/batch/batch.model';
import { Crop } from '../app/modules/crop/crop.model';
import { Order } from '../app/modules/order/order.model';
import { Payment } from '../app/modules/payment/payment.model';
import { User } from '../app/modules/user/user.model';

const IMG = (file: string) => `${config.clientUrls[0].replace(/\/$/, '')}/images/${file}`;
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY);

/** Demo accounts (listed in the README for examiners). */
export const DEMO_USERS = [
  { name: 'Rafiq Islam', email: 'admin@krishihaat.com', password: process.env.SEED_ADMIN_PASSWORD || 'Admin@123', role: 'admin', district: 'Dhaka', isVerified: true },
  { name: 'Abdul Karim', email: 'operator@krishihaat.com', password: process.env.SEED_OPERATOR_PASSWORD || 'Operator@123', role: 'operator', district: 'Rajshahi', farmName: 'Barind Mango Growers', phone: '01811223344', address: 'Godagari, Rajshahi', isVerified: true },
  { name: 'Shahana Begum', email: 'operator2@krishihaat.com', password: process.env.SEED_OPERATOR_PASSWORD || 'Operator@123', role: 'operator', district: 'Dinajpur', farmName: 'Birganj Paddy Farmers', phone: '01722334455', address: 'Birganj, Dinajpur', isVerified: true },
  { name: 'Hakimpur Lichu Samity', email: 'operator3@krishihaat.com', password: process.env.SEED_OPERATOR_PASSWORD || 'Operator@123', role: 'operator', district: 'Dinajpur', farmName: 'Hakimpur Lichu Samity', phone: '01933445566', address: 'Hakimpur, Dinajpur', isVerified: false },
  { name: 'Nusrat Jahan', email: 'user@krishihaat.com', password: process.env.SEED_USER_PASSWORD || 'User@1234', role: 'user', district: 'Dhaka', phone: '01712345678', address: 'House 7, Road 3, Mirpur 10, Dhaka', isVerified: false },
  { name: 'Tanvir Ahmed', email: 'user2@krishihaat.com', password: process.env.SEED_USER_PASSWORD || 'User@1234', role: 'user', district: 'Chattogram', phone: '01612345678', address: 'GEC Circle, Chattogram', isVerified: false },
] as const;

const CROPS = [
  { name: 'Himsagar Mango', category: 'Fruit', image: IMG('rajshahi-mango-in-the-garden.jpg'), season: 'May to June', description: 'Sweet, fibreless mango from Rajshahi and Chapai Nawabganj, picked at first colour.' },
  { name: 'Langra Mango', category: 'Fruit', image: IMG('a-vibrant-pile-of-ripe-mangoes-in.jpg'), season: 'June to July', description: 'Aromatic green-skinned mango with a thin stone, best eaten fully ripe.' },
  { name: 'Ashwina Mango', category: 'Fruit', image: IMG('assina-mango-of-rajshahi.jpg'), season: 'July to September', description: 'Late-season mango that keeps the market going after the early varieties end.' },
  { name: 'Bombai Lychee', category: 'Fruit', image: IMG('lychee-fruits-and-seed.jpg'), season: 'May to June', description: 'Juicy Dinajpur lychee with a deep red skin and small seed.' },
  { name: 'Sundarbans Honey', category: 'Honey & Dairy', image: IMG('honey-collection-in-sundarbans.jpg'), season: 'April to June', description: 'Wild khalisha and goran honey collected by mouals in the Sundarbans.' },
  { name: 'Padma Hilsa', category: 'Fish', image: IMG('hilsa-fish-in-dhaka-9-cropped.jpg'), season: 'June to October', description: 'River hilsa landed at Chandpur, iced the same day.' },
  { name: 'Chinigura Rice', category: 'Rice & Grain', image: IMG('mushqbudji-rice-grains-close-up.jpg'), season: 'November to January', description: 'Small-grain aromatic rice for polao and payesh.' },
  { name: 'Katarivog Rice', category: 'Rice & Grain', image: IMG('rice-harvesting-by-farmers-in-a-wetland.jpg'), season: 'November to December', description: 'Fragrant fine rice from Dinajpur, sun-dried after threshing.' },
  { name: 'Khejur Gur', category: 'Honey & Dairy', image: IMG('date-palm-jaggery-jessore-bangladesh-dsc00369.jpg'), season: 'December to February', description: 'Date-palm jaggery from Jashore, boiled down from fresh winter sap.' },
  { name: 'Diamond Potato', category: 'Vegetable', image: IMG('potato-harvest-matlab.jpg'), season: 'February to March', description: 'Firm, smooth-skinned potato from Munshiganj fields.' },
  { name: 'Bogura Green Chilli', category: 'Spice', image: IMG('green-chilis.jpg'), season: 'All year', description: 'Hot green chilli picked daily from Bogura char lands.', isActive: false },
] as const;

type BatchSeed = {
  crop: string; title: string; image: string; district: string; harvestIn: number; totalKg: number; soldKg: number;
  price: number; min: number; delivery: number; status: 'open' | 'dispatched' | 'delivered' | 'cancelled'; op: 1 | 2;
  description: string;
};

const BATCHES: BatchSeed[] = [
  // These three take the open batches past 9, so /batches has a second page. Listed first so the home page keeps its newest six.
  { crop: 'Sundarbans Honey', title: 'Shyamnagar Goran honey, summer flow', image: 'honey-collection-in-sundarbans.jpg', district: 'Satkhira', harvestIn: 95, totalKg: 250, soldKg: 0, price: 1050, min: 1, delivery: 120, status: 'open', op: 1, description: 'Goran honey collected by mouals from the Satkhira side of the Sundarbans. Darker and fuller than khalisha, strained through cloth and packed in 1 kg jars.' },
  { crop: 'Katarivog Rice', title: 'Rangpur Katarivog, small-mill batch', image: 'display-bowls-of-different-rice-grains-at.jpg', district: 'Rangpur', harvestIn: 110, totalKg: 1800, soldKg: 0, price: 112, min: 10, delivery: 180, status: 'open', op: 2, description: 'Fine Katarivog grown near Rangpur, sun-dried and milled in small lots after harvest. Packed in 10 kg bags.' },
  { crop: 'Diamond Potato', title: 'Bogura Diamond Potato, field-fresh', image: 'potato-harvest-matlab.jpg', district: 'Bogura', harvestIn: 68, totalKg: 2200, soldKg: 0, price: 34, min: 20, delivery: 120, status: 'open', op: 2, description: 'Diamond potatoes lifted from sandy Bogura soil, hand-sorted and packed in 20 kg net bags within two days of harvest.' },
  { crop: 'Himsagar Mango', title: 'Rajshahi Himsagar Mango, early harvest', image: 'rajshahi-mango-in-the-garden.jpg', district: 'Rajshahi', harvestIn: 23, totalKg: 2000, soldKg: 1240, price: 120, min: 5, delivery: 150, status: 'open', op: 1, description: 'Himsagar from 40-year-old trees on the Barind tract, picked by hand at first colour and packed the same day in 10 kg ventilated crates lined with straw. No carbide, no formalin. Expect fruit of 250 to 350 g that ripens three to five days after it reaches you.' },
  { crop: 'Langra Mango', title: 'Chapai Nawabganj Langra, tree-ripened', image: 'a-vibrant-pile-of-ripe-mangoes-in.jpg', district: 'Chapai Nawabganj', harvestIn: 37, totalKg: 1500, soldKg: 380, price: 110, min: 5, delivery: 150, status: 'open', op: 1, description: 'Langra left on the tree a few extra days for full aroma, then packed in single layers so the thin skin does not bruise. Best eaten within four days of delivery.' },
  { crop: 'Sundarbans Honey', title: 'Koyra wild Khalisha honey, spring flow', image: 'honey-collection-in-sundarbans.jpg', district: 'Khulna', harvestIn: 18, totalKg: 300, soldKg: 216, price: 1200, min: 1, delivery: 120, status: 'open', op: 1, description: 'Raw khalisha honey from the first spring flow, strained through cloth only. Light, floral and slow to crystallise. Packed in 1 kg glass jars.' },
  { crop: 'Padma Hilsa', title: 'Padma Hilsa, Chandpur landing', image: 'hilsa-fish-in-dhaka-9-cropped.jpg', district: 'Chandpur', harvestIn: 64, totalKg: 600, soldKg: 190, price: 1450, min: 2, delivery: 200, status: 'open', op: 2, description: 'Hilsa of 900 g to 1.2 kg from the Padma near Chandpur, iced on the boat and delivered in insulated boxes within a day of landing.' },
  { crop: 'Chinigura Rice', title: 'Setabganj Chinigura, new crop', image: 'mushqbudji-rice-grains-close-up.jpg', district: 'Dinajpur', harvestIn: 120, totalKg: 3000, soldKg: 660, price: 165, min: 10, delivery: 180, status: 'open', op: 2, description: 'New-season Chinigura from Setabganj, husked in small batches and packed in 10 kg jute bags. Short grain with a strong polao aroma.' },
  { crop: 'Katarivog Rice', title: 'Birganj Katarivog paddy, sun-dried', image: 'rice-harvesting-by-farmers-in-a-wetland.jpg', district: 'Dinajpur', harvestIn: 98, totalKg: 2500, soldKg: 600, price: 105, min: 10, delivery: 180, status: 'open', op: 2, description: 'Katarivog rice from our own fields in Birganj, sun-dried on bamboo mats after threshing and milled to order.' },
  { crop: 'Khejur Gur', title: 'Jashore Khejur Gur, first tapping', image: 'date-palm-jaggery-jessore-bangladesh-dsc00369.jpg', district: 'Jashore', harvestIn: 150, totalKg: 400, soldKg: 140, price: 520, min: 2, delivery: 150, status: 'open', op: 1, description: 'Patali and liquid gur boiled from the first winter sap, no sugar added. Packed in clay pots and food-grade tubs.' },
  { crop: 'Bombai Lychee', title: 'Dinajpur Bombai Lychee, morning pick', image: 'lychee-fruits-and-seed.jpg', district: 'Dinajpur', harvestIn: 11, totalKg: 800, soldKg: 800, price: 330, min: 3, delivery: 150, status: 'open', op: 2, description: 'Bombai lychee picked before sunrise and bunched with leaves to keep them fresh. All kilos of this batch have been booked.' },
  { crop: 'Diamond Potato', title: 'Munshiganj Diamond Potato, cold-store grade', image: 'potato-harvest-matlab.jpg', district: 'Munshiganj', harvestIn: 75, totalKg: 1000, soldKg: 1000, price: 38, min: 20, delivery: 120, status: 'open', op: 2, description: 'Diamond potatoes graded for size and cured before packing. Sold out for this season.' },
  { crop: 'Himsagar Mango', title: 'Rajshahi Gopalbhog, early', image: 'a-box-filled-with-ripe-mangoes-featuring.jpg', district: 'Rajshahi', harvestIn: -6, totalKg: 800, soldKg: 800, price: 115, min: 5, delivery: 150, status: 'dispatched', op: 1, description: 'Early Gopalbhog from Bagha orchards, packed in 10 kg crates. On its way to buyers.' },
  { crop: 'Ashwina Mango', title: 'Rajshahi Ashwina, late season', image: 'assina-mango-of-rajshahi.jpg', district: 'Rajshahi', harvestIn: -40, totalKg: 1200, soldKg: 1150, price: 90, min: 10, delivery: 150, status: 'delivered', op: 1, description: 'Late-season Ashwina from last year, delivered to every buyer.' },
  { crop: 'Padma Hilsa', title: 'Meghna Hilsa, July landing', image: 'hilsa-fish-in-dhaka-9-cropped.jpg', district: 'Chandpur', harvestIn: -3, totalKg: 300, soldKg: 120, price: 1400, min: 2, delivery: 200, status: 'cancelled', op: 2, description: 'Cancelled after the fishing ban was extended; paid buyers are being refunded.' },
];

async function seed() {
  if (config.env === 'production' && process.env.SEED_FORCE !== 'true') {
    throw new Error('Refusing to seed in production. Set SEED_FORCE=true if you really mean it.');
  }
  await connectDB();
  const db = mongoose.connection.db!;
  console.log('Clearing KrishiHaat collections…');
  const oldDemo = await User.find({ email: { $in: DEMO_USERS.map((u) => u.email) } }).select('_id').lean();
  const oldIds = oldDemo.map((u) => u._id);
  await Promise.all([
    Crop.deleteMany({}), Batch.deleteMany({}), Order.deleteMany({}), Payment.deleteMany({}),
    User.deleteMany({ _id: { $in: oldIds } }),
    db.collection('account').deleteMany({ userId: { $in: oldIds } }),
    db.collection('session').deleteMany({ userId: { $in: oldIds } }),
  ]);

  // Users plus BetterAuth credential accounts (passwords hashed the way BetterAuth expects).
  const users = new Map<string, { _id: Types.ObjectId; name: string; farmName?: string }>();
  for (const u of DEMO_USERS) {
    const { password, ...profile } = u;
    const doc = await User.create({ ...profile, emailVerified: true, image: '' });
    await db.collection('account').insertOne({
      accountId: doc._id.toString(), // BetterAuth requires accountId === user id for credentials
      providerId: 'credential',
      userId: doc._id,
      password: await hashPassword(password),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    users.set(u.email, { _id: doc._id, name: doc.name, farmName: doc.farmName });
  }

  const crops = await Crop.insertMany(CROPS.map((c) => ({ isActive: true, ...c })));
  const cropByName = new Map<string, (typeof crops)[number]>(crops.map((c) => [c.name, c]));
  console.log(`Created ${users.size} users and ${crops.length} crops`);

  const ops = { 1: DEMO_USERS[1], 2: DEMO_USERS[2] } as const;
  const buyers = [DEMO_USERS[4], DEMO_USERS[5]];
  let orderCount = 0;
  let tranSeq = 1000;

  for (const [i, b] of BATCHES.entries()) {
    const crop = cropByName.get(b.crop)!;
    const op = ops[b.op];
    const batch = await Batch.create({
      cropId: crop._id, cropName: crop.name, category: crop.category, title: b.title, description: b.description,
      image: IMG(b.image), district: b.district, harvestDate: inDays(b.harvestIn), totalKg: b.totalKg,
      availableKg: b.totalKg - b.soldKg, pricePerKg: b.price, minOrderKg: b.min, deliveryCharge: b.delivery,
      status: b.status, operatorName: op.name, operatorEmail: op.email, farmName: op.farmName,
      createdAt: inDays(-30 + i), updatedAt: inDays(-30 + i),
    });

    // Split the sold kilos into a few paid orders from the two demo buyers.
    let remaining = b.soldKg;
    let n = 0;
    while (remaining > 0) {
      const buyer = buyers[n % 2];
      const qty = n === 2 || remaining <= b.min * 2 ? remaining : Math.max(b.min, Math.round(remaining / 3));
      remaining -= qty;
      n += 1;
      const total = qty * b.price + b.delivery;
      const tranId = `KH-SEED-${tranSeq++}`;
      const status = b.status === 'open' ? 'confirmed' : b.status;
      const createdAt = inDays(-20 + i - n);
      const order = await Order.create({
        batchId: batch._id, batchTitle: batch.title, cropName: crop.name, image: batch.image, harvestDate: batch.harvestDate,
        operatorEmail: op.email, farmName: op.farmName, buyerName: buyer.name, buyerEmail: buyer.email, buyerPhone: buyer.phone,
        deliveryAddress: buyer.address, deliveryDistrict: buyer.district, quantityKg: qty, pricePerKg: b.price,
        deliveryCharge: b.delivery, totalAmount: total, status,
        paymentStatus: b.status === 'cancelled' ? 'refund_pending' : 'paid', tranId, createdAt, updatedAt: createdAt,
      });
      await Payment.create({
        orderId: order._id, batchId: batch._id, tranId, valId: `SEEDVAL${tranSeq}`, amount: total, currency: 'BDT',
        status: 'VALID', cardType: ['bKash-bKash', 'NAGAD-Nagad', 'VISA-Dutch Bangla'][n % 3], buyerEmail: buyer.email,
        operatorEmail: op.email, cropName: crop.name, createdAt, updatedAt: createdAt,
      });
      orderCount += 1;
    }
  }

  // A failed and a cancelled attempt so the payment history and admin filters have data.
  const hilsa = await Batch.findOne({ title: 'Padma Hilsa, Chandpur landing' }).lean();
  if (hilsa) {
    for (const [status, payStatus] of [['failed', 'FAILED'], ['failed', 'CANCELLED']] as const) {
      const tranId = `KH-SEED-${tranSeq++}`;
      const buyer = DEMO_USERS[4];
      const order = await Order.create({
        batchId: hilsa._id, batchTitle: hilsa.title, cropName: hilsa.cropName, image: hilsa.image, harvestDate: hilsa.harvestDate,
        operatorEmail: hilsa.operatorEmail, farmName: hilsa.farmName, buyerName: buyer.name, buyerEmail: buyer.email,
        buyerPhone: buyer.phone, deliveryAddress: buyer.address, deliveryDistrict: buyer.district, quantityKg: 2,
        pricePerKg: hilsa.pricePerKg, deliveryCharge: hilsa.deliveryCharge, totalAmount: 2 * hilsa.pricePerKg + hilsa.deliveryCharge,
        status, paymentStatus: 'unpaid', tranId,
      });
      await Payment.create({
        orderId: order._id, batchId: hilsa._id, tranId, amount: order.totalAmount, currency: 'BDT', status: payStatus,
        buyerEmail: buyer.email, operatorEmail: hilsa.operatorEmail, cropName: hilsa.cropName,
      });
    }
  }

  console.log(`Created ${BATCHES.length} batches and ${orderCount + 2} orders with payments`);
  await mongoose.disconnect();
}

seed().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
