import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { Mail, Lock, User, Phone, MapPin, Award, AlertCircle, Eye, EyeOff } from 'lucide-react';
import GoogleSignInButton from '../../components/GoogleSignInButton.jsx';
import LeafletMap from '../../components/LeafletMap.jsx';
import { SERVICE_SKILLS } from '../../constants/serviceSkills.js';
import { isStrongPassword } from '../../services/passwordValidation.js';

const Register = () => {
  const { register, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialRole = searchParams.get('role') || 'customer';

  const [role, setRole] = useState(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [gender, setGender] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  
  const [lat, setLat] = useState(null);
  const [lng, setLng] = useState(null);
  const hasLocation = lat !== null && lat !== '' && lng !== null && lng !== ''
    && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));

  // Provider details
  const [skills, setSkills] = useState([]);
  const [experience, setExperience] = useState(1);
  const [serviceRadiusKm, setServiceRadiusKm] = useState(20);
  const [cnicNumber, setCnicNumber] = useState('');
  const [idDocumentImage, setIdDocumentImage] = useState('');
  const [certificateImage, setCertificateImage] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleFileToDataUrl = (file, setter) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Uploaded document image must be 2MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setter(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  };

  const handleGoogleCredential = async (credential, nonce) => {
    setError('');
    setLoading(true);
    try {
      const result = await googleLogin(credential, nonce);
      if (result?.mfaRequired) {
        navigate('/login', { state: { googleMfaTempToken: result.tempToken } });
        return;
      }

      navigate('/');
    } catch (err) {
      console.error('Google sign-up failed:', err);
      setError(err.response?.data?.message || 'Google sign-up failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSkillToggle = (skillValue) => {
    if (skills.includes(skillValue)) {
      setSkills(skills.filter(s => s !== skillValue));
    } else {
      setSkills([...skills, skillValue]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isStrongPassword(password)) {
      setError('Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol.');
      return;
    }

    if (role === 'provider' && skills.length === 0) {
      setError('Please select at least one skill/category');
      return;
    }

    if (role === 'provider') {
      const normalizedCnic = cnicNumber.replace(/-/g, '').trim();
      if (!/^\d{13}$/.test(normalizedCnic)) {
        setError('Please enter a valid 13-digit CNIC / National ID number.');
        return;
      }
      if (!idDocumentImage) {
        setError('Please upload a clear photo of your CNIC / National ID card for verification.');
        return;
      }
    }

    if (!hasLocation) {
      setError('Choose your exact location using the location button or by selecting a point on the map.');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        email,
        password,
        name,
        gender,
        phone,
        role,
        address,
        lat,
        lng,
        ...(role === 'provider' && {
          skills,
          experience,
          serviceRadiusKm: Number(serviceRadiusKm) || 20,
          cnicNumber: cnicNumber.trim(),
          idDocumentImage,
          ...(certificateImage ? { certificateImage } : {}),
        }),
      };

      const loggedUser = await register(payload);

      navigate('/verify-email', { state: { email: loggedUser.email } });
    } catch (err) {
      console.error('Registration failed:', err);
      setError(err.response?.data?.message || 'Registration failed. Please review values.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto my-12 px-6 font-sans">
      <div className="glass-panel p-8 rounded-3xl border border-white/10 shadow-2xl relative">
        <h2 className="text-2xl font-bold font-display text-white mb-2">Create Account</h2>
        <p className="text-xs text-dark-300 mb-8">Join HomeEase to connect with verified partners or request home service bookings.</p>

        {/* Role Toggle Switch */}
        <div className="grid grid-cols-2 p-1 bg-dark-900 border border-white/5 rounded-xl mb-8">
          <button
            type="button"
            onClick={() => setRole('customer')}
            className={`py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              role === 'customer'
                ? 'bg-primary-600 text-white shadow-lg border border-primary-500/20'
                : 'text-dark-300 hover:text-white'
            }`}
          >
            I am a Customer
          </button>
          <button
            type="button"
            onClick={() => setRole('provider')}
            className={`py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              role === 'provider'
                ? 'bg-primary-600 text-white shadow-lg border border-primary-500/20'
                : 'text-dark-300 hover:text-white'
            }`}
          >
            I am a Provider
          </button>
        </div>

        {role === 'customer' && (
          <div className="mb-8">
            <div className="flex items-center gap-3 mb-5">
              <span className="h-px flex-1 bg-white/10" />
              <span className="text-xs text-dark-400">or sign up with</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
            <GoogleSignInButton
              onCredential={handleGoogleCredential}
              onError={setError}
              disabled={loading}
            />
            <p className="mt-2 text-center text-[11px] text-dark-400">
              Google sign-up creates a customer account. Use the form to register as a provider.
            </p>
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* General Inputs Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Full Name</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-dark-400">
                  <User className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="John Doe"
                  maxLength={100}
                  className="w-full glass-input pl-10 pr-4 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Email Address</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-dark-400">
                  <Mail className="h-4 w-4" />
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="john@example.com"
                  maxLength={254}
                  autoComplete="email"
                  className="w-full glass-input pl-10 pr-4 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="register-gender" className="block text-xs font-semibold text-dark-200">Gender</label>
              <select
                id="register-gender"
                required
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full glass-input px-4 py-2.5 rounded-xl text-sm"
              >
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Password</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-dark-400">
                  <Lock className="h-4 w-4" />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  className="w-full glass-input pl-10 pr-10 py-2.5 rounded-xl text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-dark-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-[10px] text-dark-400">At least 8 characters, with uppercase and lowercase letters, a number, and a symbol.</p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Phone Number</label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-dark-400">
                  <Phone className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  placeholder="03001234567"
                  inputMode="numeric"
                  pattern="[0-9]{11}"
                  maxLength={11}
                  className="w-full glass-input pl-10 pr-4 py-2.5 rounded-xl text-sm"
                />
              </div>
              <p className="text-[10px] text-dark-400">Enter exactly 11 digits.</p>
            </div>
          </div>

          {/* Address field */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-dark-200">Service Area / Full Address</label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-dark-400">
                <MapPin className="h-4 w-4" />
              </span>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Sector F-8, Islamabad, Pakistan"
                maxLength={255}
                className="w-full glass-input pl-10 pr-4 py-2.5 rounded-xl text-sm"
              />
            </div>
          </div>

          {/* Provider Specific Section */}
          {role === 'provider' && (
            <div className="space-y-6 pt-4 border-t border-white/5">
              <h3 className="text-md font-bold font-display text-primary-300">Professional Profile</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-dark-200">Years of Experience</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-dark-400">
                      <Award className="h-4 w-4" />
                    </span>
                    <input
                      type="number"
                      required
                      min="0"
                      max="40"
                      value={experience}
                      onChange={(e) => setExperience(e.target.value)}
                      placeholder="5"
                      className="w-full glass-input pl-10 pr-4 py-2.5 rounded-xl text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-dark-200">Service Radius (km)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="100"
                    value={serviceRadiusKm}
                    onChange={(e) => setServiceRadiusKm(e.target.value)}
                    placeholder="20"
                    className="w-full glass-input px-4 py-2.5 rounded-xl text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-dark-200">CNIC / National ID Number *</label>
                  <input
                    type="text"
                    required
                    value={cnicNumber}
                    onChange={(e) => setCnicNumber(e.target.value.replace(/[^\d-]/g, '').slice(0, 15))}
                    placeholder="35202-1234567-1"
                    className="w-full glass-input px-4 py-2.5 rounded-xl text-sm"
                  />
                  <p className="text-[10px] text-dark-400">13 digits (with or without dashes)</p>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-dark-200">ID Card / CNIC Photo * (Max 2MB)</label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    onChange={(e) => handleFileToDataUrl(e.target.files?.[0], setIdDocumentImage)}
                    className="w-full glass-input px-3 py-2 rounded-xl text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-primary-600 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
                  />
                  {idDocumentImage && <p className="text-[10px] text-emerald-400">ID document attached</p>}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-dark-200">Trade Certificate / License (Optional, Max 2MB)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFileToDataUrl(e.target.files?.[0], setCertificateImage)}
                  className="w-full glass-input px-3 py-2 rounded-xl text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-dark-700 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
                />
                {certificateImage && <p className="text-[10px] text-emerald-400">Certificate attached</p>}
              </div>

              {/* Skills selection */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-dark-200">Skills / Services Offered</label>
                <div className="flex flex-wrap gap-2">
                  {SERVICE_SKILLS.map((skill) => (
                    <button
                      key={skill.value}
                      type="button"
                      onClick={() => handleSkillToggle(skill.value)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                        skills.includes(skill.value)
                          ? 'bg-primary-500/20 border-primary-500 text-primary-300'
                          : 'bg-dark-900 border-white/5 text-dark-300 hover:text-white'
                      }`}
                    >
                      {skill.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Map coordinates picker */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-dark-200">Pin your shop/base location</label>
                <LeafletMap
                  lat={lat}
                  lng={lng}
                  onChange={(newLat, newLng, selectedAddress) => {
                    setLat(newLat);
                    setLng(newLng);
                    if (selectedAddress) setAddress(selectedAddress);
                  }}
                />
                {hasLocation && (
                  <p className="text-[10px] text-dark-400 mt-2">Selected coordinates: {Number(lat).toFixed(6)}, {Number(lng).toFixed(6)}</p>
                )}
              </div>
            </div>
          )}

          {role === 'customer' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-dark-200">Choose your location on the map</label>
              <LeafletMap
                lat={lat}
                lng={lng}
                onChange={(newLat, newLng, selectedAddress) => {
                  setLat(newLat);
                  setLng(newLng);
                  if (selectedAddress) setAddress(selectedAddress);
                }}
              />
              {hasLocation && (
                <p className="text-[10px] text-dark-400 mt-2">Selected coordinates: {Number(lat).toFixed(6)}, {Number(lng).toFixed(6)}</p>
              )}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl font-bold bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-500 hover:to-primary-600 text-white border border-primary-500/20 shadow-lg shadow-primary-950/20 transition-all cursor-pointer"
          >
            {loading ? 'Registering...' : 'Register Account'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-white/5 text-center text-xs text-dark-300">
          Already have an account?{' '}
          <Link to="/login" className="text-primary-400 hover:underline font-semibold">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Register;
