import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { trainingPageJsonLd } from '../src/lib/training-structured-data.ts';
import { DEFAULT_EVENT_LOCATION, ORGANIZATION } from '../src/lib/site.ts';
import { CONTACT_PHONE_E164 } from '../src/lib/contact.ts';

const canonicalUrl = 'https://pusattrainingk3.com/pelatihan/operator-forklift/';
const organizationId = 'https://pusattrainingk3.com/#organization';
const courseId = `${canonicalUrl}#course`;

function trainingFixture(overrides = {}) {
  return {
    title: 'Pelatihan Operator Forklift Kemnaker RI',
    description: 'Pelatihan Operator Forklift membekali tenaga kerja dengan keterampilan mengoperasikan forklift.',
    image: 'https://pusattrainingk3.com/wp-content/uploads/2026/02/forklift.jpeg',
    trainingSlug: 'operator-forklift',
    ...overrides,
  };
}

function scheduleFixture(status, attendanceMode = 'offline', overrides = {}) {
  return {
    data: {
      slug: `batch-${status}`,
      title: `Pelatihan Operator Forklift — ${status}`,
      startDate: '2026-11-17',
      endDate: '2026-11-19',
      timezone: 'Asia/Jakarta',
      status,
      delivery: {
        mode: attendanceMode === 'mixed' ? 'blended' : attendanceMode,
        attendanceMode,
      },
      venue: {
        name: 'Betracom Arena Training Center',
        address: 'Jl Raya Cifor, Cilubang Tonggoh',
        city: 'Bogor',
        province: 'Jawa Barat',
        countryCode: 'ID',
      },
      ...overrides,
    },
  };
}

function faqBlock() {
  return {
    type: 'training-faq',
    title: 'Pertanyaan Umum',
    items: [
      { question: 'Apa syarat mengikuti pelatihan?', answer: 'Peserta harus memenuhi persyaratan yang ditentukan.' },
      { question: 'Berapa lama pelatihan berlangsung?', answer: 'Pelatihan berlangsung selama tiga hari.' },
    ],
  };
}

function nodeOf(graph, type) {
  return graph.filter((node) => node['@type'] === type);
}

test('Course is the single main entity of the training graph', () => {
  const { '@graph': graph } = trainingPageJsonLd({
    training: trainingFixture(),
    schedules: [],
    blocks: [],
    canonicalUrl,
  });

  const courses = nodeOf(graph, 'Course');
  assert.equal(courses.length, 1);
  const course = courses[0];
  assert.equal(course['@id'], courseId);
  assert.equal(course.name, 'Pelatihan Operator Forklift Kemnaker RI');
  assert.equal(course.description, trainingFixture().description);
  assert.equal(course.url, canonicalUrl);
  assert.equal(course.image, trainingFixture().image);
  assert.equal(course.inLanguage, 'id-ID');
  assert.deepEqual(course.provider, { '@id': organizationId });

  const webPages = nodeOf(graph, 'WebPage');
  assert.equal(webPages.length, 1);
  assert.equal(webPages[0]['@id'], canonicalUrl);
  assert.deepEqual(webPages[0].mainEntity, { '@id': courseId });

  const breadcrumbs = nodeOf(graph, 'BreadcrumbList');
  assert.equal(breadcrumbs.length, 1);
  assert.deepEqual(
    breadcrumbs[0].itemListElement.map((item) => item.name),
    ['Beranda', 'Pelatihan', 'Pelatihan Operator Forklift Kemnaker RI'],
  );
});

test('Organization is complete regardless of any schedule status', () => {
  const graph = trainingPageJsonLd({
    training: trainingFixture(),
    schedules: [scheduleFixture('cancelled'), scheduleFixture('completed')],
    blocks: [],
    canonicalUrl,
  })['@graph'];

  const organizations = nodeOf(graph, 'Organization');
  assert.equal(organizations.length, 1);
  const organization = organizations[0];
  assert.equal(organization['@id'], organizationId);
  assert.equal(organization.name, ORGANIZATION.name);
  assert.equal(organization.alternateName, ORGANIZATION.alternateName);
  assert.equal(organization.legalName, ORGANIZATION.legalName);
  assert.equal(organization.url, ORGANIZATION.url);
  assert.equal(organization.email, ORGANIZATION.email);
  assert.equal(organization.taxID, ORGANIZATION.taxID);
  assert.equal(organization.identifier, ORGANIZATION.identifier);
  assert.equal(organization.telephone, `+${CONTACT_PHONE_E164}`);

  assert.equal(organization.address['@type'], 'PostalAddress');
  assert.ok(organization.address.streetAddress.includes(ORGANIZATION.address.street));
  assert.ok(organization.address.streetAddress.includes(ORGANIZATION.address.road));
  assert.equal(organization.address.addressLocality, ORGANIZATION.address.city);
  assert.equal(organization.address.addressRegion, ORGANIZATION.address.region);
  assert.equal(organization.address.postalCode, ORGANIZATION.address.postalCode);
  assert.equal(organization.address.addressCountry, ORGANIZATION.address.country);
});

test('every status still yields a CourseInstance and a truthful Event', () => {
  const schedules = [
    scheduleFixture('scheduled', 'offline'),
    scheduleFixture('ongoing', 'online'),
    scheduleFixture('completed', 'mixed'),
    scheduleFixture('postponed', 'offline'),
    scheduleFixture('cancelled', 'online'),
  ];
  const graph = trainingPageJsonLd({
    training: trainingFixture(),
    schedules,
    blocks: [],
    canonicalUrl,
  })['@graph'];

  const instances = nodeOf(graph, 'CourseInstance');
  assert.equal(instances.length, 5);
  for (const instance of instances) {
    assert.ok(!('course' in instance), 'course is not a valid CourseInstance property');
    assert.ok(instance.startDate);
    assert.ok(instance.endDate);
    assert.ok(instance.url);
  }
  const course = nodeOf(graph, 'Course')[0];
  assert.deepEqual(course.hasCourseInstance, instances.map((instance) => ({ '@id': instance['@id'] })));

  const modes = Object.fromEntries(instances.map((instance) => [instance.name, instance.courseMode]));
  assert.equal(modes['Pelatihan Operator Forklift — scheduled'], 'inPerson');
  assert.equal(modes['Pelatihan Operator Forklift — ongoing'], 'online');
  assert.equal(modes['Pelatihan Operator Forklift — completed'], 'blended');

  const events = nodeOf(graph, 'Event');
  assert.equal(events.length, 5);
  const statuses = Object.fromEntries(events.map((event) => [event.name, event.eventStatus]));
  assert.equal(statuses['Pelatihan Operator Forklift — scheduled'], 'https://schema.org/EventScheduled');
  assert.equal(statuses['Pelatihan Operator Forklift — ongoing'], 'https://schema.org/EventScheduled');
  assert.equal(statuses['Pelatihan Operator Forklift — completed'], 'https://schema.org/EventScheduled');
  assert.equal(statuses['Pelatihan Operator Forklift — postponed'], 'https://schema.org/EventPostponed');
  assert.equal(statuses['Pelatihan Operator Forklift — cancelled'], 'https://schema.org/EventCancelled');
});

test('missing optional fields omit keys but never nodes', () => {
  const graph = trainingPageJsonLd({
    training: trainingFixture({ image: undefined }),
    schedules: [scheduleFixture('cancelled', 'offline', { delivery: undefined, venue: undefined })],
    blocks: [],
    canonicalUrl,
  })['@graph'];

  const course = nodeOf(graph, 'Course')[0];
  assert.ok(!('image' in course));

  const instance = nodeOf(graph, 'CourseInstance')[0];
  assert.ok(!('courseMode' in instance));

  assert.equal(nodeOf(graph, 'Organization').length, 1);
  assert.equal(nodeOf(graph, 'CourseInstance').length, 1);
  assert.equal(nodeOf(graph, 'Event').length, 1);
});

test('events without a venue use the configured default location', () => {
  const graph = trainingPageJsonLd({
    training: trainingFixture(),
    schedules: [scheduleFixture('scheduled', 'offline', { delivery: undefined, venue: undefined })],
    blocks: [],
    canonicalUrl,
  })['@graph'];

  const event = nodeOf(graph, 'Event')[0];
  assert.equal(event.location['@type'], 'Place');
  assert.equal(event.location.name, DEFAULT_EVENT_LOCATION.name);
  assert.equal(event.location.address.addressLocality, DEFAULT_EVENT_LOCATION.city);
  assert.equal(event.location.address.addressCountry, DEFAULT_EVENT_LOCATION.countryCode);
});

test('FAQPage follows the presence of the training-faq block', () => {
  const withFaq = trainingPageJsonLd({
    training: trainingFixture(),
    schedules: [],
    blocks: [faqBlock()],
    canonicalUrl,
  })['@graph'];

  const faqPages = nodeOf(withFaq, 'FAQPage');
  assert.equal(faqPages.length, 1);
  assert.equal(faqPages[0]['@id'], `${canonicalUrl}#faq`);
  assert.equal(faqPages[0].mainEntity.length, 2);
  for (const question of faqPages[0].mainEntity) {
    assert.equal(question['@type'], 'Question');
    assert.equal(question.acceptedAnswer['@type'], 'Answer');
  }

  const withoutFaq = trainingPageJsonLd({
    training: trainingFixture(),
    schedules: [],
    blocks: [{ type: 'training-summary', items: [{ label: 'Durasi', value: '3 hari' }] }],
    canonicalUrl,
  })['@graph'];
  assert.equal(nodeOf(withoutFaq, 'FAQPage').length, 0);
});

test('built training pages carry one Course graph; category pages carry none', (context) => {
  const trainingPage = 'dist/pelatihan/operator-forklift/index.html';
  const categoryPage = 'dist/pelatihan/higiene-industri/index.html';
  if (!existsSync(trainingPage) || !existsSync(categoryPage)) {
    context.skip('build output not present yet');
    return;
  }

  const courseGraphs = (file) => {
    const html = readFileSync(file, 'utf8');
    const scripts = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
    return scripts
      .map((match) => JSON.parse(match[1]))
      .filter((data) => Array.isArray(data['@graph']) && data['@graph'].some((node) => node['@type'] === 'Course'));
  };

  assert.equal(courseGraphs(trainingPage).length, 1);
  assert.equal(courseGraphs(categoryPage).length, 0);
});
