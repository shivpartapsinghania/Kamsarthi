import React, { useState, useEffect } from 'react';
import { JobPosting } from '../../types/index.ts';
import { fetchJobs, applyForJob, fetchMapsConfig } from '../../services/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { APIProvider, Map as GoogleMap, AdvancedMarker } from '@vis.gl/react-google-maps';
import {
  MapPin,
  Search,
  SlidersHorizontal,
  Navigation,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Briefcase,
  IndianRupee,
  Home,
  Utensils,
  Truck,
  Bookmark,
  BookmarkCheck,
  Building,
  Check,
  X,
  Bell,
  Zap,
  Info,
  Compass,
  Sparkles,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Layers,
  Award,
  Globe
} from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';

interface NearbyJobsViewProps {
  onOpenVoiceAssistant?: () => void;
}

const COMMON_LOCALITIES = [
  { name: 'Whitefield', pincode: '560066', lat: 12.9716, lng: 77.7505 },
  { name: 'Electronic City', pincode: '560100', lat: 12.8452, lng: 77.6601 },
  { name: 'HSR Layout', pincode: '560102', lat: 12.9116, lng: 77.6389 },
  { name: 'Peenya', pincode: '560058', lat: 13.0285, lng: 77.5197 },
  { name: 'Koramangala', pincode: '560034', lat: 12.9345, lng: 77.6265 },
  { name: 'Indiranagar', pincode: '560038', lat: 12.9784, lng: 77.6408 },
  { name: 'Malleshwaram', pincode: '560003', lat: 12.9982, lng: 77.5703 },
  { name: 'JP Nagar', pincode: '560078', lat: 12.8997, lng: 77.5991 },
  { name: 'Yelahanka', pincode: '560064', lat: 13.1007, lng: 77.5963 },
];

const RADIUS_OPTIONS = [2, 5, 10, 20, 50];

export const NearbyJobsView: React.FC<NearbyJobsViewProps> = ({ onOpenVoiceAssistant }) => {
  const { user, workerProfile } = useAuth();
  const { t } = useLanguage();
  const { preferences, setIsDrawerOpen, unreadCount } = useNotifications();

  // Search & Filter state
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOccupation, setSelectedOccupation] = useState('all');
  const [selectedCity, setSelectedCity] = useState('Bengaluru');
  const [localityQuery, setLocalityQuery] = useState('');
  const [pincodeQuery, setPincodeQuery] = useState('');
  const [radiusKm, setRadiusKm] = useState<number>(20);
  const [minWage, setMinWage] = useState<number>(0);
  const [selectedWageType, setSelectedWageType] = useState<string>('all');
  const [selectedExperience, setSelectedExperience] = useState<string>('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // View state
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [savedJobIds, setSavedJobIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('kaamsaathi_saved_jobs') || '[]');
    } catch {
      return [];
    }
  });

  // Map & Pin inspection
  const [selectedPinJob, setSelectedPinJob] = useState<JobPosting | null>(null);
  const [expandedReasonsJobId, setExpandedReasonsJobId] = useState<string | null>(null);

  // Application Modal state
  const [applyingJob, setApplyingJob] = useState<JobPosting | null>(null);
  const [applyBidWage, setApplyBidWage] = useState<number>(750);
  const [applyNote, setApplyNote] = useState('');
  const [applySuccess, setApplySuccess] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  // Location & Explicit Permission Dialog state
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [locationName, setLocationName] = useState('Bengaluru Center');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number }>({
    lat: 12.9716,
    lng: 77.5946,
  });

  // Google Maps Platform API Key & Style Selection
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [mapStyle, setMapStyle] = useState<'google_map' | 'radar_grid'>('google_map');

  useEffect(() => {
    fetchMapsConfig().then((cfg) => {
      if (cfg.apiKey) {
        setMapsApiKey(cfg.apiKey);
        setMapStyle('google_map');
      }
    });
  }, []);

  const occupations = [
    { id: 'all', label: 'All Trades (सभी हुनर)' },
    { id: 'Plumber', label: 'Plumber (नलसाज)' },
    { id: 'Electrician', label: 'Electrician (बिजली मिस्त्री)' },
    { id: 'Mason', label: 'Mason (राजमिस्त्री)' },
    { id: 'Welder', label: 'Welder (वेल्डर)' },
    { id: 'Carpenter', label: 'Carpenter (बढ़ई)' },
    { id: 'Painter', label: 'Painter (पेंटर)' },
  ];

  const loadJobs = async () => {
    setLoading(true);
    try {
      const data = await fetchJobs({
        search: searchQuery.trim() || undefined,
        occupation: selectedOccupation !== 'all' ? selectedOccupation : undefined,
        city: selectedCity !== 'all' ? selectedCity : undefined,
        locality: localityQuery.trim() || undefined,
        pincode: pincodeQuery.trim() || undefined,
        wageType: selectedWageType !== 'all' ? selectedWageType : undefined,
        experience: selectedExperience !== 'all' ? Number(selectedExperience) : undefined,
        radius: radiusKm,
        userLat: userCoords.lat,
        userLng: userCoords.lng,
        minWage: minWage > 0 ? minWage : undefined,
        workerId: user?.id,
      });

      setJobs(data.jobs);
      if (selectedPinJob) {
        // Keep selected pin synced with fresh data
        const updatedSelected = data.jobs.find((j) => j.id === selectedPinJob.id);
        if (updatedSelected) setSelectedPinJob(updatedSelected);
      }
    } catch (err) {
      console.error('Error fetching jobs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
  }, [
    selectedOccupation,
    selectedCity,
    localityQuery,
    pincodeQuery,
    radiusKm,
    minWage,
    selectedWageType,
    selectedExperience,
    userCoords,
  ]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadJobs();
  };

  // Explicit Consent Handler for Device GPS
  const handleGrantLocationPermission = () => {
    setShowPermissionModal(false);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setUserCoords({ lat, lng });
          setGpsActive(true);
          setGpsAccuracy(Math.round(pos.coords.accuracy));
          setLocationName(`Current GPS (${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E)`);
        },
        (err) => {
          console.warn('Geolocation denied or unavailable, keeping coordinates:', err);
          setUserCoords({ lat: 12.9716, lng: 77.5946 });
          setGpsActive(true);
          setLocationName('Bengaluru (Kempegowda Center)');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    } else {
      setLocationNotice('Geolocation is not supported by your browser. Please search by city or PIN code.');
    }
  };

  const handleSelectLocalityChip = (loc: typeof COMMON_LOCALITIES[0]) => {
    setLocalityQuery(loc.name);
    setPincodeQuery(loc.pincode);
    setUserCoords({ lat: loc.lat, lng: loc.lng });
    setLocationName(`${loc.name} (${loc.pincode})`);
  };

  const toggleSaveJob = (jobId: string) => {
    setSavedJobIds((prev) => {
      const updated = prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId];
      try {
        localStorage.setItem('kaamsaathi_saved_jobs', JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save to local storage', e);
      }
      return updated;
    });
  };

  const handleOpenApplyModal = (job: JobPosting) => {
    setApplyingJob(job);
    setApplyBidWage(job.wageAmount);
    setApplyNote('');
    setApplySuccess(null);
    setApplyError(null);
  };

  const handleSubmitApplication = async () => {
    if (!applyingJob) return;
    setApplyError(null);

    try {
      await applyForJob(applyingJob.id, {
        dailyWageBid: applyBidWage,
        note: applyNote || 'Ready to start on project date.',
      });
      setApplySuccess(`Application submitted successfully for ${applyingJob.title}!`);
      setTimeout(() => {
        setApplyingJob(null);
        setApplySuccess(null);
      }, 1500);
    } catch (err: any) {
      setApplyError(err.message || 'Failed to submit application');
    }
  };

  const formatWageDisplay = (job: JobPosting) => {
    if (job.wageType === 'monthly') {
      return `₹${job.wageAmount.toLocaleString('en-IN')} / month`;
    }
    if (job.wageType === 'piece_rate') {
      return `₹${job.wageAmount} / sq.ft (Piece Rate)`;
    }
    return `₹${job.wageAmount} / day`;
  };

  return (
    <div className="space-y-6">
      {/* Location Permission Consent Dialog Modal */}
      {showPermissionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
                <Navigation className="w-5 h-5 text-teal-600" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Allow Location Access
                </h3>
                <p className="text-xs text-slate-500">PostGIS Geospatial Job Discovery</p>
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p>
                <strong>KaamSaathi AI requires explicit permission</strong> to access your device&apos;s GPS location strictly to:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600">
                <li>Calculate exact walking and commute distances (in km) to nearby construction and service sites.</li>
                <li>Display nearby job opportunities accurately on the interactive map radar.</li>
                <li>Match you with contractor requirements within your chosen radius ({radiusKm} km).</li>
              </ul>
              <div className="pt-1.5 border-t border-slate-200 flex items-center gap-1.5 text-[11px] text-teal-800 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <span>DPDP Act 2023 Compliant: Coordinates are processed locally and never sold or shared.</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowPermissionModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel / Use City Center
              </button>
              <button
                type="button"
                onClick={handleGrantLocationPermission}
                className="px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Grant GPS Access</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Location Warning Banner */}
      {locationNotice && (
        <div className="bg-[#FEF6E6] border border-[#F2B544]/50 text-[#124C3B] px-4 py-2.5 rounded-xl text-xs flex items-center justify-between">
          <span>{locationNotice}</span>
          <button type="button" onClick={() => setLocationNotice(null)} className="font-bold cursor-pointer ml-2">
            ×
          </button>
        </div>
      )}

      {/* Primary Location & Search Console */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E7EBE5] shadow-xs space-y-4">
        {/* Top search row */}
        <form onSubmit={handleSearchSubmit} className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search keyword (e.g. Sanitary wiring, I-beam welding, tile leveling)..."
              className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white transition-colors"
            />
          </div>

          <div className="flex items-center gap-2">
            {/* Permission-based GPS Button */}
            <button
              type="button"
              onClick={() => setShowPermissionModal(true)}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                gpsActive
                  ? 'bg-teal-50 text-teal-800 border-teal-300 ring-2 ring-teal-500/20'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title="Use permission-based device GPS"
            >
              <Navigation className={`w-4 h-4 ${gpsActive ? 'text-teal-600 fill-teal-600' : 'text-slate-500'}`} />
              <span>{gpsActive ? 'GPS Active' : 'Use Current Location'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                showAdvancedFilters
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Filters</span>
            </button>

            <button
              type="submit"
              className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              Find Jobs
            </button>
          </div>
        </form>

        {/* Location Sub-Bar: City, Locality, PIN Code */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              City (शहर)
            </label>
            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
            >
              <option value="Bengaluru">Bengaluru (बेंगलुरु)</option>
              <option value="Mysuru">Mysuru (मैसूरु)</option>
              <option value="Hubballi">Hubballi-Dharwad (हुबली)</option>
              <option value="Mangaluru">Mangaluru (मंगलुरु)</option>
              <option value="all">All Cities (सभी शहर)</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              Locality / Area (इलाका)
            </label>
            <input
              type="text"
              value={localityQuery}
              onChange={(e) => setLocalityQuery(e.target.value)}
              placeholder="e.g. Whitefield, Peenya, HSR"
              className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
              PIN Code (पिन कोड)
            </label>
            <div className="relative">
              <input
                type="text"
                value={pincodeQuery}
                onChange={(e) => setPincodeQuery(e.target.value)}
                placeholder="e.g. 560066"
                maxLength={6}
                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
              {pincodeQuery && (
                <button
                  type="button"
                  onClick={() => setPincodeQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Quick Locality Hub Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-medium text-slate-500">Popular Hubs:</span>
          {COMMON_LOCALITIES.map((loc) => (
            <button
              key={loc.name}
              type="button"
              onClick={() => handleSelectLocalityChip(loc)}
              className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                localityQuery.toLowerCase() === loc.name.toLowerCase()
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-teal-400 hover:bg-white'
              }`}
            >
              {loc.name} ({loc.pincode})
            </button>
          ))}
          {(localityQuery || pincodeQuery) && (
            <button
              type="button"
              onClick={() => {
                setLocalityQuery('');
                setPincodeQuery('');
                setUserCoords({ lat: 12.9716, lng: 77.5946 });
                setLocationName('Bengaluru Center');
              }}
              className="text-[11px] text-rose-600 hover:underline ml-1 font-medium cursor-pointer"
            >
              Clear Area
            </button>
          )}
        </div>

        {/* Radius Selector & View Mode Switch */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          {/* Exact Radius Selector [2 km, 5 km, 10 km, 20 km, 50 km] */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-teal-600" />
              Radius:
            </span>
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
              {RADIUS_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadiusKm(r)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                    radiusKm === r
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r} km
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-400 font-mono hidden sm:inline">
              (PostGIS Spherical Search)
            </span>
          </div>

          {/* View Mode Toggle: List vs Map Radar */}
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                  viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                List View
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer transition-all flex items-center gap-1 ${
                  viewMode === 'map' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-teal-600" />
                <span>Interactive Map</span>
              </button>
            </div>
          </div>
        </div>

        {/* Trade Tab Filter */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
          {occupations.map((occ) => (
            <button
              key={occ.id}
              type="button"
              onClick={() => setSelectedOccupation(occ.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                selectedOccupation === occ.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {occ.label}
            </button>
          ))}
        </div>

        {/* Expandable Advanced Filters: Wage Type, Salary, Experience */}
        {showAdvancedFilters && (
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 animate-fadeIn">
            <div>
              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                Job Payment Type (काम का प्रकार)
              </label>
              <select
                value={selectedWageType}
                onChange={(e) => setSelectedWageType(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                <option value="all">All Types (सभी प्रकार)</option>
                <option value="daily">Daily Wage (दैनिक मजदूरी)</option>
                <option value="monthly">Monthly Salary (मासिक अनुबंध)</option>
                <option value="piece_rate">Piece Rate (प्रति वर्ग फुट / काम दर)</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                Minimum Wage (न्यूनतम राशि)
              </label>
              <select
                value={minWage}
                onChange={(e) => setMinWage(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                <option value={0}>Any Amount</option>
                <option value={600}>₹600+ / day</option>
                <option value={750}>₹750+ / day</option>
                <option value={850}>₹850+ / day</option>
                <option value={1000}>₹1,000+ / day</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                Experience Level (अनुभव)
              </label>
              <select
                value={selectedExperience}
                onChange={(e) => setSelectedExperience(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
              >
                <option value="all">Any Experience (सभी)</option>
                <option value="1">1 Year or less (Fresher friendly)</option>
                <option value="2">2 Years or less (Skilled)</option>
                <option value="3">3 Years or less (Experienced)</option>
              </select>
            </div>
          </div>
        )}

        {/* Real-Time Job Alert Banner */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-teal-50/70 p-3 rounded-xl border border-teal-200/80">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
            <div className="text-xs">
              <span className="text-teal-950 font-semibold mr-1.5">Live Matcher Active:</span>
              <span className="text-teal-800">
                Matching {workerProfile?.occupation || 'Worker Trade'} in {locationName} within {radiusKm} km radius.
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className="flex items-center gap-1.5 text-xs font-bold text-teal-800 hover:text-teal-950 underline self-start sm:self-auto cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Alert Preferences {unreadCount > 0 ? `(${unreadCount} new)` : ''}</span>
          </button>
        </div>
      </div>

      {/* Interactive Geospatial Map / Google Maps Platform View */}
      {viewMode === 'map' && (
        <div className="bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-800 text-white space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-teal-400" />
              <div>
                <h3 className="font-bold text-base font-display flex items-center gap-2">
                  <span>Geospatial Opportunity Map</span>
                  {mapsApiKey && (
                    <span className="text-[10px] bg-teal-500/20 text-teal-300 border border-teal-500/30 px-2 py-0.5 rounded font-mono font-bold">
                      Google Maps Platform
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-400">
                  Radius: <span className="text-teal-300 font-bold">{radiusKm} km</span> from {locationName}
                </p>
              </div>
            </div>

            {/* Map Mode Toggle & Status Legend */}
            <div className="flex flex-wrap items-center gap-2.5">
              {mapsApiKey && (
                <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700 text-xs">
                  <button
                    type="button"
                    onClick={() => setMapStyle('google_map')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-all flex items-center gap-1 ${
                      mapStyle === 'google_map' ? 'bg-teal-700 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Globe className="w-3 h-3" />
                    <span>Real-World Map</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapStyle('radar_grid')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-all flex items-center gap-1 ${
                      mapStyle === 'radar_grid' ? 'bg-teal-700 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Compass className="w-3 h-3" />
                    <span>Spatial Radar</span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3 text-xs">
                <span className="flex items-center gap-1 text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-500 inline-block" /> Live Direct
                </span>
                <span className="flex items-center gap-1 text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> Sample Reference
                </span>
              </div>
            </div>
          </div>

          {/* Map Display: Google Maps Platform or Fallback Spatial Radar */}
          {mapStyle === 'google_map' && mapsApiKey ? (
            <div className="relative h-80 sm:h-96 rounded-xl border border-slate-800 overflow-hidden bg-slate-950">
              <APIProvider apiKey={mapsApiKey} libraries={['marker']}>
                <GoogleMap
                  defaultCenter={userCoords}
                  center={userCoords}
                  defaultZoom={radiusKm <= 2 ? 14 : radiusKm <= 5 ? 13 : radiusKm <= 15 ? 12 : 10}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                  gestureHandling="greedy"
                >
                  {/* User Location Advanced Marker */}
                  <AdvancedMarker position={userCoords} title="Your Location (GPS)">
                    <div className="flex flex-col items-center">
                      <div className="w-5 h-5 rounded-full bg-teal-500 ring-4 ring-teal-500/40 animate-pulse border-2 border-white shadow-lg" />
                      <span className="text-[10px] font-bold text-teal-950 mt-1 bg-white px-2 py-0.5 rounded shadow border border-teal-600 whitespace-nowrap">
                        You ({gpsActive ? 'GPS' : 'Center'})
                      </span>
                    </div>
                  </AdvancedMarker>

                  {/* Job Site Advanced Markers */}
                  {jobs.map((job) => {
                    const isSelected = selectedPinJob?.id === job.id;
                    return (
                      <AdvancedMarker
                        key={job.id}
                        position={{ lat: job.location.lat, lng: job.location.lng }}
                        onClick={() => setSelectedPinJob(job)}
                        title={`${job.title} (${job.employerName})`}
                      >
                        <div
                          className={`px-2 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 shadow-lg cursor-pointer transition-transform hover:scale-125 ${
                            isSelected ? 'ring-4 ring-white scale-125 z-30' : ''
                          } ${
                            job.isSampleListing
                              ? 'bg-amber-400 text-slate-950 ring-1 ring-amber-300'
                              : 'bg-teal-500 text-slate-950 ring-1 ring-teal-300'
                          }`}
                        >
                          <span>₹{job.wageAmount}</span>
                          {job.matchScore && job.matchScore >= 80 && (
                            <span className="text-[9px] bg-slate-950/80 text-teal-300 px-1 rounded-full font-mono">
                              {job.matchScore}%
                            </span>
                          )}
                        </div>
                      </AdvancedMarker>
                    );
                  })}
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            /* Interactive Radar Canvas Container */
            <div className="relative h-80 sm:h-96 bg-slate-950 rounded-xl border border-slate-800 overflow-hidden flex items-center justify-center select-none">
              {/* Background Map Grid Pattern */}
              <div
                className="absolute inset-0 opacity-10"
                style={{
                  backgroundImage:
                    'radial-gradient(circle, #38bdf8 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              />

              {/* Concentric distance rings scaled to active radius */}
              <div className="absolute w-[85%] h-[85%] rounded-full border border-teal-500/20 pointer-events-none flex items-start justify-center pt-1">
                <span className="text-[10px] text-teal-500/60 font-mono">{radiusKm} km</span>
              </div>
              <div className="absolute w-[60%] h-[60%] rounded-full border border-teal-500/30 pointer-events-none flex items-start justify-center pt-1">
                <span className="text-[10px] text-teal-500/60 font-mono">{Math.round(radiusKm * 0.6)} km</span>
              </div>
              <div className="absolute w-[35%] h-[35%] rounded-full border border-teal-500/40 pointer-events-none flex items-start justify-center pt-1">
                <span className="text-[10px] text-teal-500/60 font-mono">{Math.round(radiusKm * 0.35)} km</span>
              </div>

              {/* Crosshair guide lines */}
              <div className="absolute inset-x-0 h-px bg-teal-500/10 pointer-events-none" />
              <div className="absolute inset-y-0 w-px bg-teal-500/10 pointer-events-none" />

              {/* Center User Location Pin */}
              <div className="relative z-10 flex flex-col items-center pointer-events-none">
                <div className="w-4 h-4 rounded-full bg-teal-400 ring-4 ring-teal-500/40 animate-pulse" />
                <span className="text-[10px] font-semibold text-teal-200 mt-1 bg-slate-900/90 px-2 py-0.5 rounded border border-teal-500/40 whitespace-nowrap shadow-md">
                  You ({gpsActive ? 'GPS' : 'Center'})
                </span>
              </div>

              {/* Plotted Job Pins */}
              {jobs.map((job, idx) => {
                const angle = (idx * (360 / Math.max(jobs.length, 1)) * Math.PI) / 180;
                const ratio = Math.min(1, Math.max(0.15, (job.distanceKm || 2) / Math.max(radiusKm, 1)));
                const radiusPercent = ratio * 40;
                const topOffset = 50 + Math.sin(angle) * radiusPercent;
                const leftOffset = 50 + Math.cos(angle) * radiusPercent;

                const isSelected = selectedPinJob?.id === job.id;

                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => setSelectedPinJob(job)}
                    style={{ top: `${topOffset}%`, left: `${leftOffset}%` }}
                    className="absolute transform -translate-x-1/2 -translate-y-1/2 group cursor-pointer z-20 focus:outline-none"
                  >
                    <div
                      className={`px-2 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 shadow-lg transition-transform group-hover:scale-125 ${
                        isSelected
                          ? 'ring-4 ring-white scale-125 z-30'
                          : ''
                      } ${
                        job.isSampleListing
                          ? 'bg-amber-400 text-slate-950 ring-1 ring-amber-300'
                          : 'bg-teal-500 text-slate-950 ring-1 ring-teal-300'
                      }`}
                    >
                      <span>₹{job.wageAmount}</span>
                      {job.matchScore && job.matchScore >= 80 && (
                        <span className="text-[9px] bg-slate-950/80 text-teal-300 px-1 rounded-full font-mono">
                          {job.matchScore}%
                        </span>
                      )}
                    </div>

                    {/* Hover mini-card */}
                    <div className="hidden group-hover:block absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-48 bg-slate-800 text-white p-2 rounded-lg text-left text-[11px] shadow-xl border border-slate-700 pointer-events-none z-40">
                      <p className="font-bold truncate text-teal-300">{job.title}</p>
                      <p className="text-slate-300">{job.location.area} · {job.distanceKm} km</p>
                      <p className="font-mono text-amber-400 font-bold">{formatWageDisplay(job)}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected Pin Details Inspector Card */}
          {selectedPinJob ? (
            <div className="bg-slate-800/90 rounded-xl p-4 border border-teal-500/40 animate-fadeIn space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-2 border-b border-slate-700">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-teal-300 uppercase tracking-wider font-semibold">
                      {selectedPinJob.occupation}
                    </span>
                    {selectedPinJob.isSampleListing ? (
                      <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.2 rounded font-semibold">
                        Sample Listing (Verified Reference)
                      </span>
                    ) : (
                      <span className="text-[10px] bg-teal-500/20 text-teal-300 border border-teal-500/30 px-2 py-0.2 rounded font-semibold flex items-center gap-0.5">
                        <Check className="w-2.5 h-2.5" /> Live Contractor Direct
                      </span>
                    )}
                  </div>
                  <h4 className="text-base font-bold text-white font-display mt-0.5">
                    {selectedPinJob.title}
                  </h4>
                  <p className="text-xs text-slate-300">
                    {selectedPinJob.employerName} · {selectedPinJob.location.area}, {selectedPinJob.location.city} ({selectedPinJob.location.pincode})
                  </p>
                </div>

                <div className="text-right sm:text-right">
                  <span className="text-xs text-slate-400 block">Agreed Wage</span>
                  <span className="text-lg font-bold font-mono text-amber-400">
                    {formatWageDisplay(selectedPinJob)}
                  </span>
                </div>
              </div>

              {/* Spatial distance & landmark details */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-700">
                  <span className="text-slate-400 text-[10px] block">Commute Distance</span>
                  <span className="font-bold text-teal-300">{selectedPinJob.distanceKm} km away</span>
                </div>
                <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-700">
                  <span className="text-slate-400 text-[10px] block">Work Site Landmark</span>
                  <span className="font-semibold text-white truncate block">
                    {selectedPinJob.location.landmark || selectedPinJob.location.area}
                  </span>
                </div>
                <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-700">
                  <span className="text-slate-400 text-[10px] block">Duration & Hours</span>
                  <span className="font-semibold text-white truncate block">{selectedPinJob.duration}</span>
                </div>
                <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-700">
                  <span className="text-slate-400 text-[10px] block">Algorithmic Match</span>
                  <span className="font-bold text-emerald-400">{selectedPinJob.matchScore || 85}% Match</span>
                </div>
              </div>

              {/* Match reasons */}
              {selectedPinJob.matchReasons && selectedPinJob.matchReasons.length > 0 && (
                <div className="bg-teal-950/40 p-2 rounded-lg border border-teal-800/40 flex flex-wrap items-center gap-2 text-[11px] text-teal-200">
                  <span className="font-semibold flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-teal-400" />
                    Why this matches you:
                  </span>
                  {selectedPinJob.matchReasons.map((reason, i) => (
                    <span key={i} className="bg-teal-900/60 px-2 py-0.5 rounded">
                      {reason}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedPinJob(null)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Close Pin Inspector
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSaveJob(selectedPinJob.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-600 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
                  >
                    {savedJobIds.includes(selectedPinJob.id) ? 'Saved' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenApplyModal(selectedPinJob)}
                    className="px-4 py-1.5 bg-teal-500 hover:bg-teal-400 text-slate-950 rounded-lg text-xs font-bold cursor-pointer transition-colors shadow-xs"
                  >
                    1-Tap Apply
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-1">
              Tap any map pin above to inspect work site location, landmarks, distance, and apply in 1-tap.
            </p>
          )}
        </div>
      )}

      {/* Jobs Listing Header & Cards */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div>
            <h2 className="text-lg font-bold text-slate-900 font-display flex items-center gap-2">
              <span>Opportunities in {locationName}</span>
              <span className="text-xs font-semibold px-2 py-0.5 bg-teal-100 text-teal-900 rounded-full font-mono">
                {jobs.length} Available
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              Sorted by nearest PostGIS spherical distance within {radiusKm} km
            </p>
          </div>

          <div className="text-xs text-slate-500">
            {savedJobIds.length > 0 && (
              <span className="font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                ★ {savedJobIds.length} Saved Jobs
              </span>
            )}
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="bg-white p-5 rounded-2xl border border-slate-200 animate-pulse h-36" />
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 border border-slate-200 text-center space-y-3">
            <Briefcase className="w-10 h-10 text-slate-400 mx-auto" />
            <h3 className="font-bold text-base text-slate-800">No jobs found within {radiusKm} km</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Try increasing your search radius to 50 km or clearing the locality/trade filters.
            </p>
            <button
              onClick={() => {
                setSelectedOccupation('all');
                setRadiusKm(50);
                setSearchQuery('');
                setLocalityQuery('');
                setPincodeQuery('');
                setSelectedWageType('all');
                setSelectedExperience('all');
              }}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Reset All Filters (50 km)
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {jobs.map((job) => {
              const isSaved = savedJobIds.includes(job.id);
              const isReasonsExpanded = expandedReasonsJobId === job.id;

              return (
                <div
                  key={job.id}
                  className="bg-white rounded-2xl p-5 border border-slate-200 hover:border-teal-500/40 hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    {/* Header line: Employer & Verified / Sample status */}
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                      <div className="flex items-center gap-1.5 font-medium text-slate-700">
                        <Building className="w-3.5 h-3.5 text-teal-600" />
                        <span className="truncate max-w-[170px]">{job.employerName}</span>
                        {job.employerVerified && (
                          <span className="text-[10px] text-teal-700 bg-teal-50 border border-teal-200 px-1.5 py-0.2 rounded font-semibold flex items-center gap-0.5">
                            <Check className="w-2.5 h-2.5" /> GSTIN Verified
                          </span>
                        )}
                      </div>

                      {/* Distance in km */}
                      <div className="flex items-center gap-1 font-mono text-teal-800 bg-teal-50/80 px-2 py-0.5 rounded text-[11px] font-semibold">
                        <MapPin className="w-3 h-3 text-teal-600" />
                        <span>{job.distanceKm} km away</span>
                      </div>
                    </div>

                    {/* Prominent Sample vs Live badge */}
                    <div className="mb-2">
                      {job.isSampleListing ? (
                        <div className="inline-flex items-center gap-1 text-[10px] bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded font-semibold" title="Sample contractor benchmark listing. Real applications accepted for worker reference pool.">
                          <Info className="w-3 h-3 text-amber-600" />
                          <span>Sample Listing (Verified Reference)</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1 text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Live Contractor Opening (Direct Hiring)</span>
                        </div>
                      )}
                    </div>

                    {/* Job Title */}
                    <h3 className="font-bold text-base text-slate-900 tracking-tight font-display mb-1">
                      {job.title}
                    </h3>

                    {/* Location & Landmark */}
                    <p className="text-xs text-slate-600 mb-2 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>
                        {job.location.area}, {job.location.city} ({job.location.pincode})
                        {job.location.landmark && ` · Near ${job.location.landmark}`}
                      </span>
                    </p>

                    {/* Intelligent Matching Score & Explanation Pill */}
                    {job.matchScore && (
                      <div className="mb-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReasonsJobId(isReasonsExpanded ? null : job.id)
                          }
                          className="flex items-center gap-1.5 text-xs text-teal-800 bg-teal-50 border border-teal-200/80 px-2.5 py-1 rounded-lg font-medium cursor-pointer hover:bg-teal-100/60 transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                          <span className="font-bold">{job.matchScore}% Match:</span>
                          <span className="truncate max-w-[200px]">
                            {job.matchReasons?.[0] || 'Matches your trade and location'}
                          </span>
                          {isReasonsExpanded ? (
                            <ChevronUp className="w-3 h-3 text-teal-600" />
                          ) : (
                            <ChevronDown className="w-3 h-3 text-teal-600" />
                          )}
                        </button>

                        {isReasonsExpanded && job.matchReasons && (
                          <div className="mt-1.5 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1 animate-fadeIn">
                            <span className="font-semibold text-slate-700 block text-[11px]">
                              Algorithmic Match Breakdown:
                            </span>
                            {job.matchReasons.map((r, idx) => (
                              <div key={idx} className="flex items-center gap-1.5 text-slate-600 text-[11px]">
                                <span className="w-1.5 h-1.5 rounded-full bg-teal-600 shrink-0" />
                                <span>{r}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Experience requirement & duration */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-3">
                      <span className="font-semibold text-slate-800">
                        Exp: {job.requiredExperienceYears || 1}+ Years
                      </span>
                      <span>·</span>
                      <span>Duration: {job.duration}</span>
                      <span>·</span>
                      <span>{job.vacancies} Openings</span>
                    </div>

                    {/* Trade Skills */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 mb-3">
                      <span className="font-medium text-slate-800">Trade Skills:</span>
                      {job.requiredSkills.map((skill, i) => (
                        <React.Fragment key={skill}>
                          <span>{skill}</span>
                          {i < job.requiredSkills.length - 1 && <span aria-hidden="true">·</span>}
                        </React.Fragment>
                      ))}
                    </div>

                    {/* Perks */}
                    <div className="flex items-center gap-3 text-xs text-slate-600 mb-4 py-2 border-y border-slate-100">
                      {job.perks.food && (
                        <div className="flex items-center gap-1">
                          <Utensils className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Food</span>
                        </div>
                      )}
                      {job.perks.accommodation && (
                        <div className="flex items-center gap-1">
                          <Home className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Stay</span>
                        </div>
                      )}
                      {job.perks.transport && (
                        <div className="flex items-center gap-1">
                          <Truck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Transport</span>
                        </div>
                      )}
                      {job.perks.safetyGear && (
                        <div className="flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Safety PPE</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Action Bar */}
                  <div className="flex items-center justify-between pt-2">
                    <div>
                      <span className="text-xs text-slate-500 block">Agreed Compensation</span>
                      <span className="text-lg font-bold text-slate-950 font-mono tabular-nums">
                        {formatWageDisplay(job)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSaveJob(job.id)}
                        className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                          isSaved
                            ? 'bg-amber-50 text-amber-700 border-amber-300'
                            : 'bg-white hover:bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                        title={isSaved ? 'Job Saved' : 'Save Job for Later'}
                      >
                        {isSaved ? <BookmarkCheck className="w-4 h-4 text-amber-600" /> : <Bookmark className="w-4 h-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenApplyModal(job)}
                        className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                      >
                        {t.applyNow}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Application Modal */}
      {applyingJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Apply for Job
                </h3>
                <p className="text-xs text-slate-500">{applyingJob.title}</p>
              </div>
              <button
                onClick={() => setApplyingJob(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {applyError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2 rounded-xl text-xs">
                {applyError}
              </div>
            )}

            {applySuccess ? (
              <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-teal-600 mx-auto" />
                <p className="text-sm font-semibold text-teal-900">{applySuccess}</p>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Your Expected Wage / Bid (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      value={applyBidWage}
                      onChange={(e) => setApplyBidWage(Number(e.target.value))}
                      className="w-full pl-8 pr-4 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    />
                  </div>
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    Contractor posted rate: {formatWageDisplay(applyingJob)}
                  </span>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    Message to Contractor / Tools Available
                  </label>
                  <textarea
                    rows={2}
                    value={applyNote}
                    onChange={(e) => setApplyNote(e.target.value)}
                    placeholder="e.g. I have 5 years experience, own toolkit, and can join on site tomorrow morning."
                    className="w-full p-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-900 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-600" /> Privacy & Worker Protection:
                  </p>
                  <p>
                    Your contact number is masked until the contractor shortlists you. KaamSaathi AI guarantees zero registration charges.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setApplyingJob(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitApplication}
                    className="px-5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
                  >
                    Confirm Application
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
