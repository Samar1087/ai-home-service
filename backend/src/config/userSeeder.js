import bcrypt from 'bcrypt';
import { User } from '../models/index.js';

export const seedDefaultUsers = async () => {
  try {
    const count = await User.count();
    if (count === 0) {
      console.log('Seeding default platform users with secure bcrypt hashing (rounds: 12)...');
      
      const adminPassword = await bcrypt.hash('admin123', 12);
      const customerPassword = await bcrypt.hash('customer123', 12);
      const providerPassword = await bcrypt.hash('provider123', 12);

      await User.bulkCreate([
        {
          email: 'admin@homeease.ai',
          password: adminPassword,
          name: 'Super Administrator',
          phone: '03000000000',
          role: 'admin',
          status: 'active',
          isEmailVerified: true,
          address: 'Main HQ, Blue Area, Islamabad',
          lat: 33.6992,
          lng: 73.0644,
          skills: [],
          experience: 0,
          rating: 5.0,
          availability: false,
        },
        {
          email: 'customer@homeease.ai',
          password: customerPassword,
          name: 'Jane Customer',
          phone: '03009999999',
          role: 'customer',
          status: 'active',
          isEmailVerified: true,
          address: 'Sector F-8, Islamabad',
          lat: 33.6844,
          lng: 73.0479,
          skills: [],
          experience: 0,
          rating: 5.0,
          availability: false,
        },
        {
          email: 'ali@homeease.ai',
          password: providerPassword,
          name: 'Muhammad Ali',
          phone: '03001111111',
          role: 'provider',
          status: 'active',
          isEmailVerified: true,
          address: 'Sector F-7, Islamabad',
          lat: 33.7011,
          lng: 73.0560,
          skills: ['electrician'],
          experience: 8,
          rating: 4.9,
          availability: true,
        },
        {
          email: 'kamran@homeease.ai',
          password: providerPassword,
          name: 'Kamran Khan',
          phone: '03002222222',
          role: 'provider',
          status: 'active',
          isEmailVerified: true,
          address: 'Sector I-8, Islamabad',
          lat: 33.6420,
          lng: 73.0760,
          skills: ['electrician'],
          experience: 4,
          rating: 4.5,
          availability: true,
        },
        {
          email: 'zahid@homeease.ai',
          password: providerPassword,
          name: 'Zahid Mehmood',
          phone: '03003333333',
          role: 'provider',
          status: 'active',
          isEmailVerified: true,
          address: 'Sector G-9, Islamabad',
          lat: 33.6780,
          lng: 73.0280,
          skills: ['plumber'],
          experience: 12,
          rating: 4.8,
          availability: true,
        },
      ]);
      
      console.log('Default users seeded successfully!');
    }
  } catch (error) {
    console.error('Error seeding default users:', error);
    throw error;
  }
};
