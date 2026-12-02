import React, { useEffect, useState } from 'react';
import { AlertCircle, Award, BadgeCheck, Camera, Check, Mail, MapPin, Pencil, Phone, Save, User, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import LeafletMap from '../../components/LeafletMap.jsx';
import { SERVICE_SKILLS } from '../../constants/serviceSkills.js';

const Profile = () => {
  const { user, updateProfile, sendEmailOtp, verifyEmailOtp, fetchProfile } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({});
  const [verificationCode, setVerificationCode] = useState('');
  const [verificationCodeSent, setVerificationCodeSent] = useState(false);
  const [verificationCooldown, setVerificationCooldown] = useState(0);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [isVerifyingEmail, setIsVerifyingEmail] = useState(false);

  useEffect(() => {
    if (verificationCooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setVerificationCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [verificationCooldown]);

  useEffect(() => {
    setForm({
      name: user?.name || '',
      gender: user?.gender || '',
      phone: user?.phone || '',
      address: user?.address || '',
      lat: user?.lat ?? null,
      lng: user?.lng ?? null,
      skills: user?.skills || [],
      specializedSkills: (user?.specializedSkills || []).join(', '),
      experience: user?.experience ?? 0,
      equipment: (user?.equipment || []).join(', '),
      manpower: user?.manpower ?? 1,
      maxJobSize: user?.maxJobSize ?? '',
      minJobPrice: user?.minJobPrice ?? '',
      maxJobPrice: user?.maxJobPrice ?? '',
      availability: user?.availability ?? true,
      profileImage: user?.profileImage || '',
    });
  }, [user]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleImageChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP image.');
      event.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Your profile image must be 2 MB or smaller.');
      event.target.value = '';
      return;
    }

    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((current) => ({ ...current, profileImage: reader.result }));
      } else {
        setError('Could not read this image. Please choose another file.');
      }
    };
    reader.onerror = () => setError('Could not read this image. Please choose another file.');
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const toggleSkill = (skill) => {
    setForm((current) => ({
      ...current,
      skills: current.skills.includes(skill)
        ? current.skills.filter((item) => item !== skill)
        : [...current.skills, skill],
    }));
  };

  const cancelEditing = () => {
    setForm({
      name: user?.name || '',
      gender: user?.gender || '',
      phone: user?.phone || '',
      address: user?.address || '',
      lat: user?.lat ?? null,
      lng: user?.lng ?? null,
      skills: user?.skills || [],
      specializedSkills: (user?.specializedSkills || []).join(', '),
      experience: user?.experience ?? 0,
      equipment: (user?.equipment || []).join(', '),
      manpower: user?.manpower ?? 1,
      maxJobSize: user?.maxJobSize ?? '',
      minJobPrice: user?.minJobPrice ?? '',
      maxJobPrice: user?.maxJobPrice ?? '',
      availability: user?.availability ?? true,
      profileImage: user?.profileImage || '',
    });
    setError('');
    setIsEditing(false);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setIsSaving(true);

    try {
      const profileData = {
        name: form.name.trim(),
        gender: form.gender,
        phone: form.phone.trim(),
        address: form.address.trim(),
        lat: form.lat,
        lng: form.lng,
        profileImage: form.profileImage,
      };
      if (user.role === 'provider') {
        profileData.skills = form.skills;
        profileData.specializedSkills = form.specializedSkills.split(',').map((item) => item.trim()).filter(Boolean);
        profileData.experience = Number(form.experience);
        profileData.availability = form.availability;
        profileData.equipment = form.equipment.split(',').map((item) => item.trim()).filter(Boolean);
        profileData.manpower = Number(form.manpower);
        profileData.maxJobSize = form.maxJobSize === '' ? null : Number(form.maxJobSize);
        profileData.minJobPrice = form.minJobPrice === '' ? null : Number(form.minJobPrice);
        profileData.maxJobPrice = form.maxJobPrice === '' ? null : Number(form.maxJobPrice);
      }

      await updateProfile(profileData);
      setIsEditing(false);
      setNotice('Your profile has been updated.');
    } catch (saveError) {
      console.error('Failed to update profile:', saveError);
      setError(saveError.response?.data?.message || 'Could not save your profile. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendVerificationCode = async () => {
    setError('');
    setNotice('');
    setIsSendingVerification(true);

    try {
      const response = await sendEmailOtp(user.email);
      setVerificationCodeSent(true);
      setVerificationCooldown(60);
      setNotice(response.message || 'If your email needs verification, a code will be sent.');
    } catch (sendError) {
      console.error('Failed to send profile email verification code:', sendError);
      setError(sendError.response?.data?.message || 'Could not send a verification code. Please try again.');
      if (sendError.response?.status === 429) setVerificationCooldown(60);
    } finally {
      setIsSendingVerification(false);
    }
  };

  const handleVerifyEmail = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setIsVerifyingEmail(true);

    try {
      await verifyEmailOtp(user.email, verificationCode);
      await fetchProfile();
      setVerificationCode('');
      setVerificationCodeSent(false);
    } catch (verifyError) {
      console.error('Failed to verify profile email:', verifyError);
      setError(verifyError.response?.data?.message || 'Could not verify your email. Please try again.');
    } finally {
      setIsVerifyingEmail(false);
    }
  };

  const skillLabels = (user?.skills || []).map((skill) =>
    SERVICE_SKILLS.find((option) => option.value === skill)?.label || skill,
  );

  return (
    <section className="max-w-5xl mx-auto px-4 py-8 md:px-6 md:py-12 mb-12">
      <div className="glass-panel rounded-3xl border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex flex-col gap-6 border-b border-white/5 bg-gradient-to-br from-primary-950/50 via-transparent to-transparent p-6 sm:flex-row sm:items-center md:p-8">
          <div className="relative h-24 w-24 shrink-0">
            <div className="h-24 w-24 overflow-hidden rounded-2xl border border-white/15 bg-dark-900 shadow-lg">
              {form.profileImage ? (
                <img src={form.profileImage} alt={`${user?.name || 'Profile'} profile`} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-primary-300">
                  <User className="h-10 w-10" aria-hidden="true" />
                </div>
              )}
            </div>
            {isEditing && (
              <label
                htmlFor="profile-image"
                className="absolute -bottom-2 -right-2 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-dark-800 bg-primary-500 text-white shadow-lg transition-colors hover:bg-primary-400"
                title="Change profile photo"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">Change profile photo</span>
              </label>
            )}
            <input id="profile-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} className="sr-only" disabled={!isEditing} />
            {isEditing && form.profileImage && (
              <button
                type="button"
                onClick={() => setForm((current) => ({ ...current, profileImage: '' }))}
                className="mt-3 block w-24 text-center text-xs font-medium text-dark-300 transition-colors hover:text-white"
              >
                Remove photo
              </button>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-primary-300">Account overview</p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold font-display text-white md:text-3xl">{user?.name || 'My Profile'}</h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-400/20 bg-primary-400/10 px-3 py-1 text-xs font-semibold capitalize text-primary-200">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {user?.role}
              </span>
              {user?.isEmailVerified && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-dark-300">Manage your personal details and how you connect with HomeEase.</p>
            {isEditing && <p className="mt-2 text-xs text-dark-400">JPG, PNG, or WebP · up to 2 MB</p>}
          </div>
          {!isEditing && !(user?.role === 'provider' && !user.isEmailVerified) && (
            <button
              type="button"
              onClick={() => { setNotice(''); setIsEditing(true); }}
              className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-500 sm:self-center"
            >
              <Pencil className="h-4 w-4" />
              Edit Profile
            </button>
          )}
        </div>

        <div className="p-6 md:p-8">
          {error && (
            <div role="alert" className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-300 flex items-center gap-2">
              <Check className="h-4 w-4 flex-shrink-0" />
              {notice}
            </div>
          )}

          {(user?.role === 'customer' || user?.role === 'provider') && !user?.isEmailVerified && (
            <section className="mb-8 rounded-2xl border border-white/10 bg-dark-900/50 p-5" aria-labelledby="email-verification-heading">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 id="email-verification-heading" className="flex items-center gap-2 text-lg font-semibold text-white">
                    <Mail className="h-5 w-5 text-primary-400" aria-hidden="true" />
                    Email verification
                  </h2>
                  <p className="mt-1 text-sm text-dark-300">{user.email}</p>
                </div>
                {!user.isEmailVerified && (
                  <button
                    type="button"
                    onClick={handleSendVerificationCode}
                    disabled={isSendingVerification || isVerifyingEmail || verificationCooldown > 0}
                    className="inline-flex shrink-0 items-center justify-center rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSendingVerification
                      ? 'Sending...'
                      : verificationCooldown > 0
                        ? `Resend code in ${verificationCooldown}s`
                        : verificationCodeSent
                          ? 'Resend verification code'
                          : 'Send verification code'}
                  </button>
                )}
              </div>
              {!user.isEmailVerified && verificationCodeSent && (
                <form onSubmit={handleVerifyEmail} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1 space-y-2">
                    <label htmlFor="profile-verification-code" className="block text-xs font-semibold text-dark-200">6-digit verification code</label>
                    <input
                      id="profile-verification-code"
                      type="text"
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      value={verificationCode}
                      onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="w-full glass-input px-4 py-3 rounded-xl text-sm tracking-[0.3em]"
                      placeholder="000000"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isVerifyingEmail || verificationCode.length !== 6}
                    className="inline-flex items-center justify-center rounded-xl border border-primary-500/30 px-4 py-3 text-sm font-semibold text-primary-200 transition-colors hover:bg-primary-500/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isVerifyingEmail ? 'Verifying...' : 'Verify email'}
                  </button>
                </form>
              )}
            </section>
          )}

          <form onSubmit={handleSave} className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="profile-name" className="block text-xs font-semibold text-dark-200">Full Name</label>
                {isEditing ? (
                  <input id="profile-name" name="name" value={form.name || ''} onChange={handleChange} required maxLength={100} className="w-full glass-input px-4 py-3 rounded-xl text-sm" />
                ) : (
                  <p className="flex items-center gap-2 text-white"><User className="h-4 w-4 text-primary-400" />{user?.name}</p>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="profile-email" className="block text-xs font-semibold text-dark-200">Email Address</label>
                  {user?.isEmailVerified && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                      Verified
                    </span>
                  )}
                </div>
                <input id="profile-email" value={user?.email || ''} readOnly className="w-full glass-input px-4 py-3 rounded-xl text-sm opacity-70 cursor-not-allowed" />
                {isEditing && <p className="text-xs text-dark-400">Email address cannot be changed here.</p>}
              </div>
              <div className="space-y-2">
                <label htmlFor="profile-phone" className="block text-xs font-semibold text-dark-200">Phone Number</label>
                {isEditing ? (
                  <input
                    id="profile-phone"
                    name="phone"
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{11}"
                    value={form.phone || ''}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      phone: event.target.value.replace(/\D/g, '').slice(0, 11),
                    }))}
                    maxLength={11}
                    className="w-full glass-input px-4 py-3 rounded-xl text-sm"
                  />
                ) : (
                  <p className="flex items-center gap-2 text-white"><Phone className="h-4 w-4 text-primary-400" />{user?.phone || 'Not provided'}</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="profile-gender" className="block text-xs font-semibold text-dark-200">Gender</label>
                {isEditing ? (
                  <select id="profile-gender" name="gender" value={form.gender || ''} onChange={handleChange} className="w-full glass-input px-4 py-3 rounded-xl text-sm">
                    <option value="">Select gender</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                ) : (
                  <p className="text-white">{{
                    male: 'Male',
                    female: 'Female',
                    other: 'Other',
                    prefer_not_to_say: 'Prefer not to say',
                  }[user?.gender] || 'Not provided'}</p>
                )}
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-dark-200">Account Type</label>
                <p className="capitalize text-white">{user?.role}</p>
              </div>
              <div className="space-y-2 md:col-span-2">
                <label htmlFor="profile-address" className="block text-xs font-semibold text-dark-200">Address / Service Area</label>
                {isEditing ? (
                  <input id="profile-address" name="address" value={form.address || ''} onChange={handleChange} maxLength={255} className="w-full glass-input px-4 py-3 rounded-xl text-sm" />
                ) : (
                  <p className="flex items-start gap-2 text-white"><MapPin className="h-4 w-4 text-primary-400 mt-0.5" />{user?.address || 'Not provided'}</p>
                )}
              </div>
            </div>

            {user?.role === 'provider' && (
              <div className="space-y-5 pt-6 border-t border-white/5">
                <h2 className="text-lg font-semibold text-white">Professional Profile</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label htmlFor="profile-experience" className="block text-xs font-semibold text-dark-200">Years of Experience</label>
                    {isEditing ? (
                      <input id="profile-experience" name="experience" type="number" min="0" max="40" step="1" value={form.experience ?? 0} onChange={handleChange} className="w-full glass-input px-4 py-3 rounded-xl text-sm" />
                    ) : (
                      <p className="flex items-center gap-2 text-white"><Award className="h-4 w-4 text-primary-400" />{user?.experience ?? 0} years</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-dark-200">Availability</label>
                    {isEditing ? (
                      <label className="inline-flex items-center gap-3 text-sm text-dark-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(form.availability)}
                          onChange={(event) => setForm((current) => ({ ...current, availability: event.target.checked }))}
                          className="h-4 w-4 accent-primary-500"
                        />
                        Accepting new bookings
                      </label>
                    ) : (
                      <p className={user?.availability ? 'text-emerald-300' : 'text-dark-300'}>{user?.availability ? 'Available for bookings' : 'Not accepting bookings'}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <label className="block text-xs font-semibold text-dark-200">
                    Equipment available (comma separated)
                    {isEditing ? (
                      <input name="equipment" value={form.equipment || ''} onChange={handleChange} placeholder="Ladder, drill, safety gear" className="mt-2 w-full glass-input rounded-xl px-4 py-3 text-sm" />
                    ) : (
                      <span className="mt-2 block text-sm font-normal text-white">{user?.equipment?.join(', ') || 'Not specified'}</span>
                    )}
                  </label>
                  <label className="block text-xs font-semibold text-dark-200">
                    Team size
                    {isEditing ? (
                      <input name="manpower" type="number" min="1" max="50" step="1" value={form.manpower ?? 1} onChange={handleChange} className="mt-2 w-full glass-input rounded-xl px-4 py-3 text-sm" />
                    ) : (
                      <span className="mt-2 block text-sm font-normal text-white">{user?.manpower ?? 1}</span>
                    )}
                  </label>
                  <label className="block text-xs font-semibold text-dark-200">
                    Maximum job size handled
                    {isEditing ? (
                      <input name="maxJobSize" type="number" min="0" step="any" value={form.maxJobSize ?? ''} onChange={handleChange} className="mt-2 w-full glass-input rounded-xl px-4 py-3 text-sm" />
                    ) : (
                      <span className="mt-2 block text-sm font-normal text-white">{user?.maxJobSize ?? 'Not specified'}</span>
                    )}
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    {['minJobPrice', 'maxJobPrice'].map((field) => (
                      <label key={field} className="block text-xs font-semibold text-dark-200">
                        {field === 'minJobPrice' ? 'Minimum job price' : 'Maximum job price'}
                        {isEditing ? (
                          <input name={field} type="number" min="0" step="0.01" value={form[field] ?? ''} onChange={handleChange} className="mt-2 w-full glass-input rounded-xl px-3 py-3 text-sm" />
                        ) : (
                          <span className="mt-2 block text-sm font-normal text-white">{user?.[field] != null ? `Rs. ${Number(user[field]).toLocaleString()}` : 'Not specified'}</span>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-dark-200">Skills / Services Offered</label>
                  {isEditing ? (
                    <div className="flex flex-wrap gap-2">
                      {SERVICE_SKILLS.map((skill) => (
                        <button
                          key={skill.value}
                          type="button"
                          onClick={() => toggleSkill(skill.value)}
                          aria-pressed={form.skills?.includes(skill.value) || false}
                          className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                            form.skills?.includes(skill.value)
                              ? 'bg-primary-500/20 border-primary-500 text-primary-300'
                              : 'bg-dark-900 border-white/5 text-dark-300 hover:text-white'
                          }`}
                        >
                          {skill.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-white">{skillLabels.length ? skillLabels.join(', ') : 'No skills added'}</p>
                  )}
                </div>
                <label className="block text-xs font-semibold text-dark-200">
                  Specialized job skills (comma separated)
                  {isEditing ? (
                    <input name="specializedSkills" value={form.specializedSkills || ''} onChange={handleChange} placeholder="Pipe repair, electrical wiring, surface preparation" className="mt-2 w-full glass-input rounded-xl px-4 py-3 text-sm" />
                  ) : (
                    <span className="mt-2 block text-sm font-normal text-white">{user?.specializedSkills?.join(', ') || 'Not specified'}</span>
                  )}
                </label>
              </div>
            )}

            <div className="space-y-3 pt-6 border-t border-white/5">
              <h2 className="text-lg font-semibold text-white">Location</h2>
              {isEditing ? (
                <>
                  <p className="text-xs text-dark-300">Choose your address on the map or use your current location.</p>
                  <LeafletMap
                    lat={form.lat}
                    lng={form.lng}
                    onChange={(lat, lng, address) => {
                      setForm((current) => ({
                        ...current,
                        lat,
                        lng,
                        ...(address ? { address } : {}),
                      }));
                    }}
                  />
                </>
              ) : Number.isFinite(Number(user?.lat)) && Number.isFinite(Number(user?.lng)) && user?.lat != null && user?.lng != null ? (
                <LeafletMap lat={user.lat} lng={user.lng} readonly />
              ) : (
                <p className="text-sm text-dark-300">No location saved.</p>
              )}
            </div>

            {isEditing && (
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
                <button type="button" onClick={cancelEditing} disabled={isSaving} className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-white/10 text-dark-200 hover:text-white hover:bg-white/5 disabled:opacity-50">
                  <X className="h-4 w-4" />
                  Cancel
                </button>
                <button type="submit" disabled={isSaving} className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-semibold disabled:opacity-50">
                  <Save className="h-4 w-4" />
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
};

export default Profile;
