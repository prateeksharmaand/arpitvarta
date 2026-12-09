import {
  MessageCircle, Phone, Video, Search, BadgeCheck, Eye, Lock, Wallet, ShieldCheck, UserRound, Layers, Radio,
  Briefcase, Clock, Sparkles, Star, Heart, Users, Award, Globe, Mail, MapPin, HelpCircle, Zap, BookOpen,
  Calendar, CheckCircle, Headphones, Smile, TrendingUp, Facebook, Instagram, Twitter, Youtube, Linkedin,
} from 'lucide-react'

// Icons the website CMS can use, by name. Keep in step with ICON_NAMES in
// admin-portal/src/pages/SiteContentPage.jsx.
export const SITE_ICONS = {
  MessageCircle, Phone, Video, Search, BadgeCheck, Eye, Lock, Wallet, ShieldCheck, UserRound, Layers, Radio,
  Briefcase, Clock, Sparkles, Star, Heart, Users, Award, Globe, Mail, MapPin, HelpCircle, Zap, BookOpen,
  Calendar, CheckCircle, Headphones, Smile, TrendingUp, Facebook, Instagram, Twitter, Youtube, Linkedin,
}

export const siteIcon = (name, fallback = Sparkles) => SITE_ICONS[name] || fallback
