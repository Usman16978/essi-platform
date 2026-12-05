/**
 * Tests a MongoDB connection string before it is pasted into Render.
 *
 *   node scripts/test-mongo.mjs "mongodb+srv://user:pass@host/acc_automation?..."
 *
 * Prints the real error (auth, IP whitelist, DNS, …) so nobody has to guess.
 */
import mongoose from 'mongoose';

const uri = process.argv[2];

if (!uri) {
  console.error('Usage: node scripts/test-mongo.mjs "<mongodb-uri>"');
  process.exit(1);
}

const target = String(uri).trim();
console.log('Testing:', target.replace(/\/\/([^:]+):([^@]+)@/, '//$1:****@'));

try {
  await mongoose.connect(target, { serverSelectionTimeoutMS: 12000 });
  const { name, host } = mongoose.connection;
  console.log(`OK - connected to database "${name}" on ${host}`);
  await mongoose.disconnect();
  process.exit(0);
} catch (error) {
  console.error('FAILED:', error.message);

  if (/bad auth|authentication failed/i.test(error.message)) {
    console.error('\nThe username or password is wrong (or the password needs URL-encoding).');
    console.error('Reset it in Atlas -> Database Access -> Edit Password, then rebuild the string.');
  } else if (/IP|whitelist|ETIMEDOUT|ENOTFOUND/i.test(error.message)) {
    console.error('\nNetwork access problem: add 0.0.0.0/0 in Atlas -> Network Access.');
  }

  process.exit(1);
}
