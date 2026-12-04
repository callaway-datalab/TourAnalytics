// (update 1087) Where each tour course is: the live feed's schedule has no city, so a fixed list of the PGA Tour's courses
// (and the majors' and team events'), matched by a distinctive part of the course's name. A course not on the list shows
// no city. The first match wins, so the more particular names come first.
const LIST = [
  ["waialae", "Honolulu, HI"], ["kapalua", "Kapalua, HI"],
  ["pete dye stadium", "La Quinta, CA"], ["pga west", "La Quinta, CA"], ["nicklaus tournament", "La Quinta, CA"], ["la quinta country club", "La Quinta, CA"],
  ["torrey pines", "La Jolla, CA"], ["tpc scottsdale", "Scottsdale, AZ"],
  ["pebble beach", "Pebble Beach, CA"], ["spyglass", "Pebble Beach, CA"], ["monterey peninsula", "Pebble Beach, CA"],
  ["riviera", "Pacific Palisades, CA"], ["los angeles country club", "Los Angeles, CA"], ["tpc harding park", "San Francisco, CA"], ["silverado", "Napa, CA"],
  ["pga national", "Palm Beach Gardens, FL"], ["bay hill", "Orlando, FL"], ["tpc sawgrass", "Ponte Vedra Beach, FL"], ["innisbrook", "Palm Harbor, FL"], ["copperhead", "Palm Harbor, FL"],
  ["doral", "Doral, FL"], ["blue monster", "Doral, FL"], ["the concession", "Bradenton, FL"], ["tiburon", "Naples, FL"],
  ["memorial park", "Houston, TX"], ["tpc san antonio", "San Antonio, TX"], ["tpc craig ranch", "McKinney, TX"], ["colonial", "Fort Worth, TX"], ["austin country club", "Austin, TX"],
  ["augusta national", "Augusta, GA"], ["east lake", "Atlanta, GA"], ["sea island", "St. Simons Island, GA"],
  ["harbour town", "Hilton Head Island, SC"], ["congaree", "Ridgeland, SC"], ["kiawah", "Kiawah Island, SC"], ["ocean course", "Kiawah Island, SC"], ["dunes golf", "Myrtle Beach, SC"], ["tpc myrtle beach", "Murrells Inlet, SC"],
  ["tpc louisiana", "Avondale, LA"], ["quail hollow", "Charlotte, NC"], ["pinehurst", "Pinehurst, NC"], ["sedgefield", "Greensboro, NC"],
  ["tpc potomac", "Potomac, MD"], ["caves valley", "Owings Mills, MD"], ["wilmington country club", "Wilmington, DE"],
  ["oak hill", "Rochester, NY"], ["shinnecock", "Southampton, NY"], ["bethpage", "Farmingdale, NY"], ["liberty national", "Jersey City, NJ"],
  ["aronimink", "Newtown Square, PA"], ["oakmont", "Oakmont, PA"], ["philadelphia cricket", "Flourtown, PA"],
  ["valhalla", "Louisville, KY"], ["keene trace", "Nicholasville, KY"], ["muirfield village", "Dublin, OH"],
  ["tpc river highlands", "Cromwell, CT"], ["tpc boston", "Norton, MA"], ["detroit golf club", "Detroit, MI"],
  ["tpc deere run", "Silvis, IL"], ["olympia fields", "Olympia Fields, IL"], ["medinah", "Medinah, IL"], ["tpc twin cities", "Blaine, MN"], ["whistling straits", "Haven, WI"],
  ["tpc southwind", "Memphis, TN"], ["bellerive", "St. Louis, MO"], ["southern hills", "Tulsa, OK"], ["castle pines", "Castle Rock, CO"],
  ["country club of jackson", "Ridgeland, MS"], ["tpc summerlin", "Las Vegas, NV"], ["the summit club", "Las Vegas, NV"], ["black desert", "Ivins, UT"],
  ["st. george's", "Toronto, ON"], ["st georges", "Toronto, ON"], ["oakdale", "Toronto, ON"], ["osprey valley", "Caledon, ON"], ["hamilton golf", "Ancaster, ON"], ["royal montreal", "Montreal, QC"],
  ["el camaleon", "Playa del Carmen, Mexico"], ["mayakoba", "Playa del Carmen, Mexico"], ["vidanta", "Puerto Vallarta, Mexico"],
  ["corales", "Punta Cana, Dominican Republic"], ["puntacana", "Punta Cana, Dominican Republic"], ["grand reserve", "Rio Grande, Puerto Rico"],
  ["port royal", "Southampton, Bermuda"], ["albany", "New Providence, Bahamas"], ["narashino", "Inzai, Japan"],
  ["old course", "St Andrews, Scotland"], ["st andrews", "St Andrews, Scotland"], ["renaissance club", "North Berwick, Scotland"], ["royal troon", "Troon, Scotland"],
  ["royal liverpool", "Hoylake, England"], ["royal birkdale", "Southport, England"], ["royal portrush", "Portrush, Northern Ireland"],
  ["le golf national", "Paris, France"], ["marco simone", "Rome, Italy"],
];
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
export function cityOf(name) {
  const n = norm(name); if (!n) return null;
  if (/^the country club\b/.test(n)) return "Brookline, MA";
  for (const [k, v] of LIST) if (n.includes(k)) return v;
  return null;
}
